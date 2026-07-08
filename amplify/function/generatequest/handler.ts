import type {Schema} from '../../data/resource';
import { BedrockRuntimeClient,ConverseCommand, Message } from '@aws-sdk/client-bedrock-runtime';
import {env} from '$amplify/env/generateQuest'



const client = new BedrockRuntimeClient({region: "ap-northeast-1"})

const profileId = env.PROFILE_ID

export const handler: Schema["generateQuest"]["functionHandler"] = async (event) => {
    const {message} = event.arguments
    const userMessage = message?.trim() || "なんかクエストつくって";
    const conversation:Message[] =  [
        {
        role: "user",
        content:[{text: userMessage}],
        },
    ];
// conversationの命名検討

const command = new ConverseCommand({
    modelId: profileId,
    messages: conversation,
    // トークン数は要検討
    inferenceConfig:{maxTokens:512,temperature: 0.5}
});

try { 
    const responce = await client.send(command);
    const responceText = responce.output?.message?.content?.[0]?.text;
    if (!responceText){
        throw new Error(`can't catch responcetext stopReason=${responce.stopReason} `)
    }
    return responceText;
} catch (err) {
    console.log(`ERROR:Can't invoke '${profileId}'.reason:${err}`);
    throw (err)
}

}