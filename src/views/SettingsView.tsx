import { useState } from 'react';
import { useStore } from '../store';
import { runSync } from '../sync';
import { chat } from '../agent/llm';
import type { DataFile } from '../types';
import { mergeData } from '../sync/merge';

const PRESETS: Record<string, { provider: 'anthropic' | 'openai'; baseUrl: string; model: string }> = {
  Claude: { provider: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-4-5' },
  OpenAI: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o' },
  DeepSeek: { provider: 'openai', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
  通义千问: { provider: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  'Ollama 本地': { provider: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:14b' },
};

export function SettingsView() {
  const { local, setLocal, settings, setSettings, sync, getData, replaceData } = useStore();
  const g = local.github;
  const l = local.llm;
  const [test, setTest] = useState('');
  const setG = (p: Partial<typeof g>) => setLocal({ github: { ...g, ...p } });
  const setL = (p: Partial<typeof l>) => setLocal({ llm: { ...l, ...p } });

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(getData(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `planner-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const importJson = (file: File) =>
    file.text().then((t) => {
      try {
        const d = JSON.parse(t) as DataFile;
        replaceData(mergeData(getData(), d));
        useStore.setState((s) => ({ rev: s.rev + 1 }));
        alert(`已合并导入 ${d.tasks?.length ?? 0} 个任务`);
      } catch {
        alert('文件不是有效的备份 JSON');
      }
    });

  return (
    <div className="settings">
      <header className="view-head">
        <h1>设置</h1>
        <p className="muted">GitHub Token 和 API Key 只保存在这台设备的浏览器里，不会被同步到仓库。每台设备需要各自填写一次。</p>
      </header>

      <section className="card">
        <h2>GitHub 同步</h2>
        <p className="muted small">
          新建一个私有仓库（如 my-planner-data），再到 GitHub → Settings → Developer settings → Fine-grained tokens 创建 Token，Repository access 只选这个仓库，权限 Contents 设为 Read and write。
        </p>
        <div className="form2">
          <label>
            <span>用户名 / 组织</span>
            <input value={g.owner} onChange={(e) => setG({ owner: e.target.value.trim() })} placeholder="your-github-name" />
          </label>
          <label>
            <span>仓库名</span>
            <input value={g.repo} onChange={(e) => setG({ repo: e.target.value.trim() })} placeholder="my-planner-data" />
          </label>
          <label>
            <span>分支</span>
            <input value={g.branch} onChange={(e) => setG({ branch: e.target.value.trim() })} />
          </label>
          <label>
            <span>文件路径</span>
            <input value={g.path} onChange={(e) => setG({ path: e.target.value.trim() })} />
          </label>
          <label className="wide">
            <span>Token</span>
            <input type="password" value={g.token} onChange={(e) => setG({ token: e.target.value.trim() })} placeholder="github_pat_…" />
          </label>
          <label className="check-label">
            <input type="checkbox" checked={g.auto} onChange={(e) => setG({ auto: e.target.checked })} />
            自动同步（打开时、切回窗口时、修改后 5 秒）
          </label>
        </div>
        <div className="btnrow">
          <button className="btn btn-pen" onClick={() => runSync(true)} disabled={sync.status === 'syncing'}>
            {sync.status === 'syncing' ? '同步中…' : '立即同步'}
          </button>
          <span className={`sync-msg s-${sync.status}`}>
            {sync.message}
            {sync.lastAt && sync.status === 'ok' && `（${new Date(sync.lastAt).toLocaleTimeString('zh-CN')}）`}
          </span>
        </div>
      </section>

      <section className="card">
        <h2>Agent（LLM 接口）</h2>
        <div className="seg presets">
          {Object.entries(PRESETS).map(([k, v]) => (
            <button key={k} className={l.baseUrl === v.baseUrl ? 'on' : ''} onClick={() => setL(v)}>
              {k}
            </button>
          ))}
        </div>
        <div className="form2">
          <label>
            <span>接口格式</span>
            <select value={l.provider} onChange={(e) => setL({ provider: e.target.value as any })}>
              <option value="anthropic">Anthropic Messages</option>
              <option value="openai">OpenAI 兼容</option>
            </select>
          </label>
          <label>
            <span>模型</span>
            <input value={l.model} onChange={(e) => setL({ model: e.target.value.trim() })} />
          </label>
          <label className="wide">
            <span>Base URL</span>
            <input value={l.baseUrl} onChange={(e) => setL({ baseUrl: e.target.value.trim() })} />
          </label>
          <label className="wide">
            <span>API Key</span>
            <input type="password" value={l.apiKey} onChange={(e) => setL({ apiKey: e.target.value.trim() })} />
          </label>
        </div>
        <div className="btnrow">
          <button
            className="btn"
            onClick={async () => {
              setTest('测试中…');
              try {
                const r = await chat(l, '你是测试助手。', '只回复“连接成功”四个字。', 50);
                setTest(`✓ ${r.slice(0, 40)}`);
              } catch (e: any) {
                setTest(e.message);
              }
            }}
          >
            测试连接
          </button>
          <span className="sync-msg">{test}</span>
        </div>
      </section>

      <section className="card">
        <h2>层级与番茄钟</h2>
        <p className="muted small">层级名称会同步到所有设备。</p>
        <div className="form5">
          {settings.levelNames.map((n, i) => (
            <label key={i}>
              <span>L{i + 1}</span>
              <input
                value={n}
                onChange={(e) => {
                  const names = [...settings.levelNames] as typeof settings.levelNames;
                  names[i] = e.target.value;
                  setSettings({ levelNames: names });
                }}
              />
            </label>
          ))}
        </div>
        <div className="form5">
          {(
            [
              ['focusMin', '专注（分）'],
              ['shortBreakMin', '短休（分）'],
              ['longBreakMin', '长休（分）'],
              ['longEvery', '几轮后长休'],
            ] as const
          ).map(([k, label]) => (
            <label key={k}>
              <span>{label}</span>
              <input type="number" min={1} value={settings[k]} onChange={(e) => setSettings({ [k]: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
          ))}
          <label>
            <span>时间轴起止</span>
            <div className="row">
              <input type="number" min={0} max={12} value={settings.dayStartHour} onChange={(e) => setSettings({ dayStartHour: Math.min(12, Math.max(0, Number(e.target.value))) })} />
              <input type="number" min={13} max={24} value={settings.dayEndHour} onChange={(e) => setSettings({ dayEndHour: Math.min(24, Math.max(13, Number(e.target.value))) })} />
            </div>
          </label>
        </div>
      </section>

      <section className="card">
        <h2>备份</h2>
        <div className="btnrow">
          <button className="btn" onClick={exportJson}>
            导出 JSON
          </button>
          <label className="btn">
            导入并合并 JSON
            <input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
          </label>
        </div>
      </section>
    </div>
  );
}
