import { defineFunction } from "@aws-amplify/backend";

export const PROFILE_ID = "jp.anthropic.claude-sonnet-4-5-20250929-v1:0"
export const MODEL_ID = "anthropic.claude-sonnet-4-5-20250929-v1:0"


export const generateQuest = defineFunction ({
    name: 'generateQuest',
    environment: {PROFILE_ID},
    // Bedrockの生成はデフォルト3秒では足りないので延長（AppSyncの上限30秒に合わせる）
    timeoutSeconds: 30,
    // mutationのハンドラ兼DBアクセス関数なので、dataスタックに同居させて循環参照を回避
    resourceGroupName: 'data',
});

