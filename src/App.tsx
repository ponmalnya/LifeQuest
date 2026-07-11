import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/data'
import { Authenticator } from '@aws-amplify/ui-react'
import type { Schema } from '../amplify/data/resource'
import outputs from '../amplify_outputs.json'
import '@aws-amplify/ui-react/styles.css'

// generateClient より前に configure する。main.tsx で configure すると
// import 巻き上げでこのモジュールの generateClient が先に走り「not configured」になるため。
Amplify.configure(outputs)

// Step 6-(b): authMode を明示。指定漏れは「エラー無しの 0 件」になり一番デバッグしづらい。
const client = generateClient<Schema>({ authMode: 'userPool' })

type QuestSource = Schema['QuestSource']['type']
type Quest = Schema['Quest']['type']

const box: React.CSSProperties = {
  border: '1px solid var(--border, #ccc)',
  borderRadius: 8,
  padding: 16,
  marginBottom: 16,
}

function Home({ signOut, email }: { signOut?: () => void; email: string }) {
  const [sources, setSources] = useState<QuestSource[]>([])
  const [quests, setQuests] = useState<Quest[]>([])
  const [log, setLog] = useState<string[]>([])
  // log はコメントアウト中のデバッグパネルでのみ表示する。noUnusedLocals を通すための参照。
  void log

  // 登録フォーム
  const [content, setContent] = useState('')
  const [from, setFrom] = useState('')
  const [limit, setLimit] = useState('')

  // loading state（Bedrock は数秒かかる／連打で多重生成を防ぐ）
  const [loadingList, setLoadingList] = useState(false)
  const [creating, setCreating] = useState(false)
  // 生成中の QuestSource id の集合。単一値だと別の行の生成開始で上書きされ、
  // 生成中の行のボタンが復活して重複生成できてしまうため、行ごとに持つ。
  const [generatingIds, setGeneratingIds] = useState<ReadonlySet<string>>(new Set())
  // setState の反映は再レンダー待ちなので、連打の即時ガードは ref で同期的に行う
  const inFlightIds = useRef(new Set<string>())

  // 重なった refresh の順序逆転で新しい state が古い結果に潰されるのを防ぐ latest-wins ガード
  const refreshSeq = useRef(0)

  const pushLog = (m: string) =>
    setLog((prev) => [`${new Date().toLocaleTimeString()}  ${m}`, ...prev].slice(0, 40))

  // GraphQL は例外を投げない → 毎回 errors を見る
  async function refresh() {
    const seq = ++refreshSeq.current
    setLoadingList(true)
    try {
      const [s, q] = await Promise.all([
        client.models.QuestSource.list(),
        client.models.Quest.list(),
      ])
      if (s.errors) pushLog(`QuestSource.list errors: ${JSON.stringify(s.errors)}`)
      if (q.errors) pushLog(`Quest.list errors: ${JSON.stringify(q.errors)}`)
      // 後発の refresh が既に走っていたら（自分が古ければ）state を書かずに離脱
      if (seq !== refreshSeq.current) return
      setSources(s.data ?? [])
      setQuests(q.data ?? [])
    } catch (e) {
      pushLog(`refresh threw: ${String(e)}`)
    } finally {
      setLoadingList(false)
    }
  }

  useEffect(() => {
    // fetch-on-mount の定番パターン。refresh() が最初の await 前に setLoadingList(true) を呼ぶため許可する。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
    // 初回ロードのみ。以降は各操作の後で手動 refetch する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Step 6-(c): QuestSource 登録
  async function createSource(e: FormEvent) {
    e.preventDefault()
    if (!content.trim()) return
    setCreating(true)
    try {
      const { errors } = await client.models.QuestSource.create({
        QuestSourceContent: content.trim(),
        QuestSourceFrom: from.trim() || undefined,
        QuestSourceLimit: limit ? new Date(limit).toISOString() : undefined,
        QuestSourceStatus: 'pending',
      })
      if (errors) {
        pushLog(`QuestSource.create errors: ${JSON.stringify(errors)}`)
      } else {
        pushLog('QuestSource.create ok')
        setContent('')
        setFrom('')
        setLimit('')
        await refresh() // 手動 refetch
      }
    } catch (e) {
      pushLog(`QuestSource.create threw: ${String(e)}`)
    } finally {
      setCreating(false)
    }
  }

  // Step 6-(d): 生成（custom mutation は client.mutations の下。models ではない）
  async function generate(source: QuestSource) {
    if (inFlightIds.current.has(source.id)) return
    inFlightIds.current.add(source.id)
    setGeneratingIds(new Set(inFlightIds.current))
    try {
      const { data, errors } = await client.mutations.generateQuest({
        SourceId: source.id,
        message: source.QuestSourceContent ?? undefined,
      })
      if (errors) {
        pushLog(`generateQuest errors: ${JSON.stringify(errors)}`)
      } else {
        pushLog(`generateQuest ok: ${JSON.stringify(data)}`)
        // 戻り値は { QuestName, QuestClient, QuestContent } のみで id を含まない → Quest.list を refetch 必須
        await refresh()
      }
    } catch (e) {
      pushLog(`generateQuest threw: ${String(e)}`)
    } finally {
      inFlightIds.current.delete(source.id)
      setGeneratingIds(new Set(inFlightIds.current))
    }
  }

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: 24, textAlign: 'left' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ margin: 0 }}>LifeQuest</h1>
        <span style={{ fontSize: 14 }}>
          {email}{' '}
          <button type="button" onClick={signOut}>
            サインアウト
          </button>
        </span>
      </header>

      {/* Step 6-(c): 登録フォーム */}
      <section style={box}>
        <h2 style={{ marginTop: 0 }}>やることを入力</h2>
        <form onSubmit={createSource} style={{ display: 'grid', gap: 8 }}>
          <input
            placeholder="内容（必須）"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
          <input
            placeholder="依頼人（任意）"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <label style={{ fontSize: 13 }}>
            期限（任意）{' '}
            <input type="datetime-local" value={limit} onChange={(e) => setLimit(e.target.value)} />
          </label>
          <button type="submit" disabled={creating || !content.trim()}>
            {creating ? '登録中…' : '登録'}
          </button>
        </form>
      </section>

      {/* Step 6-(d): 一覧＋生成ボタン */}
      <section style={box}>
        <h2 style={{ marginTop: 0 }}>
          やること一覧{loadingList ? '（読み込み中…）' : ` (${sources.length})`}
        </h2>
        {sources.length === 0 && <p>まだありません。上のフォームから登録してください。</p>}
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
          {sources.map((s) => (
            <li key={s.id} style={{ border: '1px solid var(--border,#ddd)', borderRadius: 6, padding: 10 }}>
              <div style={{ fontWeight: 600 }}>{s.QuestSourceContent}</div>
              <div style={{ fontSize: 12, opacity: 0.7 }}>
                from: {s.QuestSourceFrom ?? '—'} / status: {s.QuestSourceStatus ?? '—'}
                {s.QuestSourceLimit ? ` / 期限: ${new Date(s.QuestSourceLimit).toLocaleString()}` : ''}
              </div>
              <button
                type="button"
                onClick={() => generate(s)}
                // 生成済みは押下不可にして二重生成を暫定的に防ぐ（失敗時は pending のままなので再試行できる）
                disabled={generatingIds.has(s.id) || s.QuestSourceStatus === 'generated'}
                style={{ marginTop: 6 }}
              >
                {generatingIds.has(s.id)
                  ? '生成中…（数秒）'
                  : s.QuestSourceStatus === 'generated'
                    ? '生成完了'
                    : 'クエスト生成'}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* Step 6-(e): Quest 一覧 */}
      <section style={box}>
        <h2 style={{ marginTop: 0 }}>Quest 一覧 ({quests.length})</h2>
        {quests.length === 0 && <p>まだありません。QuestSource から生成してください。</p>}
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 8 }}>
          {quests.map((q) => (
            <li key={q.id} style={{ border: '1px solid var(--border,#ddd)', borderRadius: 6, padding: 10 }}>
              <div style={{ fontWeight: 600 }}>
                {q.QuestIsDone ? '✅' : '⬜'} {q.QuestName}
              </div>
              <div style={{ fontSize: 12, opacity: 0.7 }}>依頼主：{q.QuestClient ?? '—'}</div>
              <div style={{ fontSize: 14 }}>{q.QuestContent}</div>
            </li>
          ))}
        </ul>
      </section>

      {/* Step 6-(b): 生の JSON 垂れ流し＋errors ログの常設デバッグパネル（必要になったらコメントを外す）
      <details style={box}>
        <summary style={{ cursor: 'pointer' }}>debug（生 JSON / errors ログ）</summary>
        <h3>log</h3>
        <pre style={{ overflowX: 'auto', background: 'var(--code-bg,#f4f3ec)', padding: 8 }}>
          {log.join('\n') || '(なし)'}
        </pre>
        <h3>QuestSource.list()</h3>
        <pre style={{ overflowX: 'auto', background: 'var(--code-bg,#f4f3ec)', padding: 8 }}>
          {JSON.stringify(sources, null, 2)}
        </pre>
        <h3>Quest.list()</h3>
        <pre style={{ overflowX: 'auto', background: 'var(--code-bg,#f4f3ec)', padding: 8 }}>
          {JSON.stringify(quests, null, 2)}
        </pre>
      </details>
      */}
    </main>
  )
}

function App() {
  return (
    <Authenticator>
      {({ signOut, user }) => (
        <Home signOut={signOut} email={user?.signInDetails?.loginId ?? user?.username ?? ''} />
      )}
    </Authenticator>
  )
}

export default App
