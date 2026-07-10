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

// この辺Claude君ががんばった
export const handler: Schema["generateQuest"]["functionHandler"] = async (event) => {
    // ── A. 入力を受け取る ──
    // event.arguments から Origin のタスク内容を取り出す
    const {message, SourceId} = event.arguments

    // ── B. Bedrockを呼ぶ ──
    // プロンプトに「JSONで {"questName":..., "questContent":...} の形式のみで返せ」と明記
    const userMessage = message?.trim() || "なんかクエストつくって";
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
        system:[{
            text:
                "あなたはクエスト生成器です。出力は次のJSONのみ。前後に文章やコードフェンスを付けない。\n" +
                '{"questName":"20字以内のクエスト名","questContent":"具体的な達成条件"}',
        }],
        // トークン数は要検討
        inferenceConfig:{maxTokens:512,temperature: 0.5},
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
        const quest = JSON.parse(responceText.slice(start, end + 1)) as {questName: string; questContent: string;}

        // ── D. 保存する ──（return より前・try の中）
        // owner を手動セット（allow.ownerDefinedIn('QuestClient') 前提）
        const identity = event.identity as { sub?: string; username?: string };
        const owner = `${identity.sub}::${identity.username}`;

        // Quest を1件作る（フィールド名は data/resource.ts の定義そのまま）
        const { errors: createErrors } = await dataClient.models.Quest.create({
            QuestName: quest.questName,
            QuestContent: quest.questContent,
            QuestClient: owner,        // ← 手動セットした owner
            QuestIsDone: false,
            // QuestLimit は nullable。source から取るなら別途 get を足す（今は省略）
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

        return { QuestName: quest.questName, QuestContent: quest.questContent };
    } catch (err) {
        // ── E. エラー処理 ──（後付けでOK：まず正常系 B〜D を通してから）
        // error.name を見て transient / permanent に分類し、
        // Origin(QuestSource) の status を対応する状態（failed 等）に更新する
        console.log(`ERROR:Can't invoke '${profileId}'.reason:${err}`);
        throw (err)
    }
}
