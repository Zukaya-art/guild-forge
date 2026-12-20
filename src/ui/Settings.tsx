import { useState } from 'react';
import { fmtDuration, fmtGold, SectionTitle } from '../components/common';
import { Crest } from '../components/Icons';
import { VERSION } from '../game/data';
import { exportSave, importSave } from '../game/save';
import { store, useGame } from '../store';

export function Settings() {
  const s = useGame();
  const [code, setCode] = useState('');
  const [exported, setExported] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const doExport = async () => {
    const c = exportSave(s);
    setExported(c);
    try {
      await navigator.clipboard.writeText(c);
      store.toast('セーブデータをコピーしました', 'success');
    } catch {
      store.toast('下の欄からコピーしてください');
    }
  };
  const doImport = () => {
    const st = importSave(code);
    if (!st) return store.toast('セーブデータが不正です', 'error');
    store.replace(st);
    setCode('');
    store.toast('セーブデータを読み込みました', 'success');
  };

  return (
    <div className="page">
      <div className="card center about">
        <Crest size={64} />
        <div className="logo-text">GUILD FORGE</div>
        <div className="muted small" data-testid="version">Ver.{VERSION}</div>
      </div>

      <SectionTitle>ギルドの記録</SectionTitle>
      <div className="card">
        <table className="stat-table">
          <tbody>
            <tr><th>創設から</th><td>{fmtDuration(Date.now() - s.createdAt)}</td></tr>
            <tr><th>依頼達成</th><td>{s.stats.questsCompleted}件</td></tr>
            <tr><th>大成功</th><td>{s.stats.greatSuccesses}回</td></tr>
            <tr><th>累計獲得</th><td>{fmtGold(s.stats.goldEarned)}G</td></tr>
            <tr><th>入手装備</th><td>{s.stats.itemsFound}個</td></tr>
          </tbody>
        </table>
      </div>

      <SectionTitle>セーブデータ</SectionTitle>
      <div className="card">
        <div className="muted small mb">進行状況は端末内に自動保存されます（5秒ごと・画面を閉じたとき）。アプリを閉じている間も依頼は進行します。</div>
        <button className="btn btn-block" onClick={() => { store.flush(); store.toast('保存しました', 'success'); }}>今すぐ保存</button>
        <button className="btn btn-block mt-s" onClick={doExport}>エクスポート（コピー）</button>
        {exported && <textarea className="code" readOnly value={exported} onFocus={(e) => e.currentTarget.select()} />}
        <textarea className="code mt-s" placeholder="エクスポートした文字列を貼り付け" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn btn-block mt-s" disabled={!code.trim()} onClick={doImport}>インポート</button>
      </div>

      <SectionTitle>データ初期化</SectionTitle>
      <div className="card">
        {!confirmReset ? (
          <button className="btn btn-danger btn-block" onClick={() => setConfirmReset(true)} data-testid="reset">最初からやり直す</button>
        ) : (
          <div className="danger-box">
            <div>すべての進行状況が失われます。よろしいですか？</div>
            <div className="row gap mt-s">
              <button className="btn grow" onClick={() => setConfirmReset(false)}>やめる</button>
              <button className="btn btn-danger grow" data-testid="reset-confirm" onClick={() => { store.reset(); setConfirmReset(false); store.toast('新しいギルドを設立しました', 'success'); }}>初期化する</button>
            </div>
          </div>
        )}
      </div>
      <div className="muted small center mt">外部サーバーへの通信は行いません。オフラインで遊べます。</div>
    </div>
  );
}
