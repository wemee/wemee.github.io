import { useEffect, useRef, useState } from 'react';
import { COMMENTS_CONFIG, canSendComments } from '@/config/comments';
import { useComments } from './useComments';
import { Turnstile, type TurnstileHandle } from './Turnstile';
import { formatRelative } from './format';
import './comments.css';

const NICK_STORAGE_KEY = 'wemee:comment-nick';

interface CommentsProps {
  /** 對應的頁面路徑,作為留言分組依據 */
  page: string;
}

export default function Comments({ page }: CommentsProps) {
  const { comments, loading, error, submit } = useComments(page);

  const [nick, setNick] = useState('');
  const [content, setContent] = useState('');
  const [link, setLink] = useState('');
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState(false);
  const [canSend, setCanSend] = useState(false);
  const turnstileRef = useRef<TurnstileHandle>(null);

  useEffect(() => {
    setCanSend(canSendComments());
    // 記住上次用的暱稱，省得每次重打
    const saved = localStorage.getItem(NICK_STORAGE_KEY);
    if (saved) setNick(saved);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    setFormError(null);

    if (!nick.trim() || !content.trim()) {
      setFormError('暱稱和內容都要寫');
      return;
    }
    if (!token) {
      setFormError('先過一下人機驗證');
      return;
    }

    setSubmitting(true);
    const result = await submit({ nick: nick.trim(), content: content.trim(), link: link.trim(), turnstileToken: token });
    setSubmitting(false);

    if (result.ok) {
      localStorage.setItem(NICK_STORAGE_KEY, nick.trim());
      setContent('');
      setLink('');
      setToken('');
      setDone(true);
      turnstileRef.current?.reset();
      window.setTimeout(() => setDone(false), 2500);
    } else {
      setFormError(result.error ?? '送出失敗');
      setToken('');
      turnstileRef.current?.reset();
    }
  }

  const count = loading ? '' : error ? '（載不到）' : `（${comments.length}）`;

  return (
    // data-nosnippet：訪客留言不該被拿去當本頁的搜尋摘要。
    <section className="sh comments" aria-labelledby="comments-heading" data-nosnippet>
      <button
        type="button"
        className="comments-toggle"
        aria-expanded={open}
        aria-controls="comments-panel"
        onClick={() => setOpen(!open)}
      >
        <h2 id="comments-heading">留言{count}</h2>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
          <path d="M12 4v16M4 12h16" />
        </svg>
      </button>

      {open && (
        <div className="comments-panel" id="comments-panel">
          <form className="comment-form" onSubmit={handleSubmit}>
            <div className="comment-form-row">
              <input
                className="comment-input"
                type="text"
                value={nick}
                maxLength={50}
                placeholder="暱稱"
                autoComplete="nickname"
                onChange={(e) => setNick(e.target.value)}
                aria-label="暱稱"
              />
              <input
                className="comment-input"
                type="url"
                value={link}
                maxLength={200}
                placeholder="你的網站（可以不填）"
                autoComplete="url"
                onChange={(e) => setLink(e.target.value)}
                aria-label="你的網站，可以不填"
              />
            </div>
            <textarea
              className="comment-input comment-textarea"
              value={content}
              maxLength={2000}
              rows={4}
              placeholder="想說什麼？"
              onChange={(e) => setContent(e.target.value)}
              aria-label="留言內容"
            />

            {/* 不能送出的地方連驗證碼都不必載入 */}
            {canSend && (
              <Turnstile
                ref={turnstileRef}
                siteKey={COMMENTS_CONFIG.TURNSTILE_SITE_KEY}
                onToken={setToken}
                onExpire={() => setToken('')}
              />
            )}

            {formError && <p className="comment-notice" role="alert">{formError}</p>}
            {done && <p className="comment-notice" role="status">收到了，謝謝。</p>}

            <div className="comment-actions">
              {!canSend && <p className="comment-notice" id="comment-preview">本機預覽不會送出留言</p>}
              <button
                className="comment-submit"
                type="submit"
                disabled={submitting || !canSend}
                aria-describedby={canSend ? undefined : 'comment-preview'}
              >
                {submitting ? '送出中…' : '送出'}
              </button>
            </div>
          </form>

          {loading && <p className="comment-status">留言載入中…</p>}
          {error && <p className="comment-status">{error}</p>}
          {!loading && !error && comments.length === 0 && (
            <p className="comment-status">還沒有人留言。你先。</p>
          )}

          <ul className="comment-list">
            {comments.map((c) => (
              <li key={c.id} className="comment-item">
                <div className="comment-meta">
                  {c.link ? (
                    <a className="comment-nick" href={c.link} target="_blank" rel="noopener nofollow ugc">
                      {c.nick}
                    </a>
                  ) : (
                    <span className="comment-nick">{c.nick}</span>
                  )}
                  <time className="comment-time" dateTime={new Date(c.createdAt).toISOString()}>
                    {formatRelative(c.createdAt)}
                  </time>
                </div>
                <p className="comment-content">{c.content}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
