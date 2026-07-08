import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data} from './data/resource';
import { PROFILE_ID,MODEL_ID } from './function/generatequest/resource';
import { generateQuest } from './function/generatequest/resource';
import { Effect,PolicyStatement } from 'aws-cdk-lib/aws-iam';


/**
 * @see https://docs.amplify.aws/react/build-a-backend/ to add storage, functions, and more
 */
export const backend =  defineBackend({
  auth,
  data,
  generateQuest,
});

backend.generateQuest.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    effect: Effect.ALLOW,
    actions:["bedrock:InvokeModel"],
    resources:[
      `arn:aws:bedrock:*:${backend.stack.account}:inference-profile/${PROFILE_ID}`,
      `arn:aws:bedrock:ap-northeast-1::foundation-model/${MODEL_ID}`
    ],

  })
  
);