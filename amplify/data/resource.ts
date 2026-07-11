import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { generateQuest } from '../function/generatequest/resource';


/*== STEP 1 ===============================================================
The section below creates a Todo database table with a "content" field. Try
adding a new "isDone" field as a boolean. The authorization rule below
specifies that any unauthenticated user can "create", "read", "update", 
and "delete" any "Todo" records.
=========================================================================*/
const schema = a.schema({
  // cloudformationはアンダーバーつかえない
  QuestSource: a
  // idはamplifyが自動で定義してくれる
    .model({
      QuestSourceContent: a.string(),
      QuestSourceFrom: a.string(),
      QuestSourceLimit: a.datetime(),
      // 二重生成を防ぐためにgeneratingは要検討
      QuestSourceStatus: a.enum(['pending','generated','fallback','failed']),
    })
    .authorization((allow) => [allow.owner()]),
  Quest: a
  .model({
    // ここにDBのモデルを定義
    QuestName: a.string(),
    QuestContent:a.string(),
    // フレーバー上の依頼主名（取得元 QuestSourceFrom を元にLLMが生成。例:「几帳面な暦の番人」）
    QuestClient: a.string(),
    // 認可用の所有者欄（旧QuestClientの役割。役割に合わせて改名）
    QuestOwner: a.string(),
    QuestLimit: a.datetime(),
    QuestIsDone: a.boolean(),
  })
  // QuestOwner を owner 欄にする → Lambda が owner を手動セットできる
  .authorization((allow) => [allow.ownerDefinedIn('QuestOwner')]),
  // authorizationはモデルのあとに付け足して認可対象を決める
  generateQuest: a
  .mutation()
  // フロントから受け取る情報
  .arguments({
    // sourceのIDはデータモデルの方に書かなくてもいいだけでargumentには明示的に書く
    SourceId: a.string().required(),
    message: (a.string()),
  })
  .returns(a.customType({
    QuestName: a.string(),
    QuestClient: a.string(),
    QuestContent: a.string()
  }))
  .handler(a.handler.function(generateQuest))
  .authorization((allow)=>[allow.authenticated()]),
  })
  // スキーマレベルで関数にDBアクセスを付与（allow.resourceはモデル個別には付けられない）
  .authorization((allow) => [allow.resource(generateQuest)]);

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    // allow.ownerはuserPoolで評価されるためidentityPoolでは評価されない
    defaultAuthorizationMode: 'userPool',
  },
});


/*== STEP 2 ===============================================================
Go to your frontend source code. From your client-side code, generate a
Data client to make CRUDL requests to your table. (THIS SNIPPET WILL ONLY
WORK IN THE FRONTEND CODE FILE.)

Using JavaScript or Next.js React Server Components, Middleware, Server 
Actions or Pages Router? Review how to generate Data clients for those use
cases: https://docs.amplify.aws/gen2/build-a-backend/data/connect-to-API/
=========================================================================*/

/*
"use client"
import { generateClient } from "aws-amplify/data";
import type { Schema } from "@/amplify/data/resource";

const client = generateClient<Schema>() // use this Data client for CRUDL requests
*/

/*== STEP 3 ===============================================================
Fetch records from the database and use them in your frontend component.
(THIS SNIPPET WILL ONLY WORK IN THE FRONTEND CODE FILE.)
=========================================================================*/

/* For example, in a React component, you can use this snippet in your
  function's RETURN statement */
// const { data: todos } = await client.models.Todo.list()

// return <ul>{todos.map(todo => <li key={todo.id}>{todo.content}</li>)}</ul>
