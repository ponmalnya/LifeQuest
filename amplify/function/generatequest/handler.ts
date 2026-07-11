import type {Schema} from '../../data/resource';
import { BedrockRuntimeClient,ConverseCommand, Message } from '@aws-sdk/client-bedrock-runtime';
import {env} from '$amplify/env/generateQuest'
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';

const client = new BedrockRuntimeClient({region: "ap-northeast-1"})
const {resourceConfig, libraryOptions} = await getAmplifyDataClientConfig(env)
Amplify.configure(resourceConfig, libraryOptions);
const dataClient = generateClient<Schema>();

const profileId = env.PROFILE_ID

// 固定の生成ルール。動的な情報（タスク内容・取得元・期限）はuserメッセージ側で渡す
const SYSTEM_PROMPT =
    "あなたは、現実のタスクを狩猟アクションゲーム風の「クエスト依頼文」に変換する生成器です。\n" +
    "出力は次のJSONのみ。前後に文章やコードフェンスを付けない。\n" +
    '{"questName":"20字以内のクエスト名","questClient":"15字以内の架空の依頼主名","questContent":"依頼主の一人称で書かれた依頼文"}\n' +
    "\n" +
    "スタイル:\n" +
    "- questName: 大仰で和風な言い回し（「〜せよ！」「〜の巻」「四字熟語＋体言止め」など）。元のタスクが連想できること。\n" +
    "- questClient: 「形容詞＋肩書き」形式の架空の人物像（例:「不運な行商人」）。入力の「取得元」から連想して作る。" +
    "例: Googleカレンダー→暦や予定の番人風、メール→文使い・飛脚風、手動入力→依頼人本人や身近な人物風。\n" +
    "- questContent: 依頼主の一人称口語で2〜4文。困りごとや背景をユーモラスに語り、" +
    "最後に「何をすれば達成なのか」が具体的に分かる一文で締める。元のタスク内容を必ず具体的に含める。\n" +
    "\n" +
    "禁止:\n" +
    "- 実在ゲームのクエスト名・依頼文・モンスター名・地名・キャラクター名の流用（文体の雰囲気だけ参考にした完全オリジナルにする）\n" +
    "- JSON以外の出力";

// この辺Claude君ががんばった
export const handler: Schema["generateQuest"]["functionHandler"] = async (event) => {
    // ── A. 入力を受け取る ──
    // event.arguments から Origin のタスク内容を取り出す
    const {message, SourceId} = event.arguments

    // ── B. Bedrockを呼ぶ ──
    // 依頼主名(questClient)の生成材料に取得元(QuestSourceFrom)を使うため、素材を先に引く
    const { data: source } = await dataClient.models.QuestSource.get({ id: SourceId });
    const taskContent = message?.trim() || source?.QuestSourceContent || "なんかクエストつくって";
    const userMessage =
        `タスク内容: ${taskContent}\n` +
        `取得元: ${source?.QuestSourceFrom || "手動入力"}\n` +
        `期限: ${source?.QuestSourceLimit ?? "なし"}`;
    const conversation:Message[] =  [
        {
        role: "user",
        content:[{text: userMessage}],
        },
    ];
    const command = new ConverseCommand({
        // このmodelidはconverseの固定の値
        modelId: profileId,
        messages: conversation,
        system:[{text: SYSTEM_PROMPT}],
        // トークン数は要検討。フレーバー文が伸びたぶん余裕を持たせ、口調の幅を出すためtemperatureも上げた
        inferenceConfig:{maxTokens:1024,temperature: 0.8},
    });

    try {
        const responce = await client.send(command);
        const responceText = responce.output?.message?.content?.[0]?.text;
        if (!responceText){
            throw new Error(`can't catch responcetext stopReason=${responce.stopReason} `)
        }
        // ── C. パースする ──
        // モデルが ```json ... ``` で囲むことがあるので、最初の { 〜 最後の } だけ抜き出す
        const start = responceText.indexOf('{');
        const end = responceText.lastIndexOf('}');
        if (start === -1 || end === -1) {
            throw new Error(`no JSON object in response: ${responceText}`);
        }
        const quest = JSON.parse(responceText.slice(start, end + 1)) as {questName: string; questClient: string; questContent: string;}

        // ── D. 保存する ──（return より前・try の中）
        // owner を手動セット（allow.ownerDefinedIn('QuestOwner') 前提）
        const identity = event.identity as { sub?: string; username?: string };
        const owner = `${identity.sub}::${identity.username}`;

        // Quest を1件作る（フィールド名は data/resource.ts の定義そのまま）
        const { errors: createErrors } = await dataClient.models.Quest.create({
            QuestName: quest.questName,
            QuestContent: quest.questContent,
            QuestClient: quest.questClient, // LLMが取得元から生成した依頼主名
            QuestOwner: owner,              // ← 手動セットした owner
            QuestIsDone: false,
            QuestLimit: source?.QuestSourceLimit ?? null,
        });
        if (createErrors) {
            console.error(createErrors);
            throw new Error('Quest.create failed');
        }

        // 素材(QuestSource)の status を generated に更新
        const { errors: updateErrors } = await dataClient.models.QuestSource.update({
            id: SourceId,
            QuestSourceStatus: 'generated',
        });
        if (updateErrors) {
            console.error(updateErrors);
            throw new Error('QuestSource.update failed');
        }

        return { QuestName: quest.questName, QuestClient: quest.questClient, QuestContent: quest.questContent };
    } catch (err) {
        // ── E. エラー処理 ──（後付けでOK：まず正常系 B〜D を通してから）
        // error.name を見て transient / permanent に分類し、
        // Origin(QuestSource) の status を対応する状態（failed 等）に更新する
        console.log(`ERROR:Can't invoke '${profileId}'.reason:${err}`);
        throw (err)
    }
}
