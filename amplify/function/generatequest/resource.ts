import { defineFunction } from "@aws-amplify/backend";

export const PROFILE_ID = "jp.anthropic.claude-haiku-4-5-20251001-v1:0"
export const MODEL_ID = "anthropic.claude-haiku-4-5-20251001-v1:0"


export const generateQuest = defineFunction ({
    name: 'generateQuest',
    environment: {PROFILE_ID},
    // Bedrockの生成はデフォルト3秒では足りないので延長（AppSyncの上限30秒に合わせる）
    timeoutSeconds: 30,
    // mutationのハンドラ兼DBアクセス関数なので、dataスタックに同居させて循環参照を回避
    resourceGroupName: 'data',
});

