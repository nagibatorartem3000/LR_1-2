import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api, fmtMoney, fmtDate } from '../api';
import { Card, Modal, Badge, Field, ErrorBanner, Empty, StatCard, confirmDialog } from '../ui';

const STATUSES = ['not_started', 'in_work', 'waiting', 'completed', 'canceled'];
const STATUS_NAMES: any = { not_started: 'Не начата', in_work: 'В работе', waiting: 'Ожидает',
  completed: 'Выполнена', canceled: 'Отменена' };

export function TaskForm(props: { initial?: any; onSaved: () => void }) {
  const [houses, setHouses] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [f, setF] = useState(props.initial || { title: '', description: '', house_id: '', meeting_id: '',
    assignee_id: '', due_date: '', priority: 'normal', reward: '', comment: '', status: 'not_started' });
  const [err, setErr] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  React.useEffect(() => {
    api.get('/houses?per_page=1000').then((d: any) => setHouses(d.items)).catch(() => {});
    api.get('/meetings?per_page=500').then((d: any) => setMeetings(d.items)).catch(() => {});
    api.get('/employees?per_page=500').then((d: any) => setEmployees(d.items)).catch(() => {});
  }, []);

  async function save() {
    setErr('');
    try {
      if (props.initial && props.initial.id) await api.put('/tasks/' + props.initial.id, f);
      else await api.post('/tasks', f);
      props.onSaved();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <div>
      <ErrorBanner message={err} />
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Название задачи *"><input className="input" value={f.title} onChange={set('title')} /></Field>
        <Field label="Исполнитель">
          <select className="input" value={f.assignee_id} onChange={set('assignee_id')}>
            <option value="">— не назначен —</option>
            {employees.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
        </Field>
        <Field label="Дом">
          <select className="input" value={f.house_id} onChange={set('house_id')}>
            <option value="">—</option>
            {houses.map((h: any) => <option key={h.id} value={h.id}>{h.address_short || h.address}</option>)}
          </select>
        </Field>
        <Field label="Собрание">
          <select className="input" value={f.meeting_id} onChange={set('meeting_id')}>
            <option value="">—</option>
            {meetings.map((m: any) => <option key={m.id} value={m.id}>{'№' + m.id + ' · ' + m.house_address + ' · ' + m.date}</option>)}
          </select>
        </Field>
        <Field label="Срок выполнения"><input type="date" className="input" value={f.due_date || ''} onChange={set('due_date')} /></Field>
        <Field label="Приоритет">
          <select className="input" value={f.priority} onChange={set('priority')}>
            <option value="low">Низкий</option><option value="normal">Обычный</option>
            <option value="high">Высокий</option><option value="urgent">Срочный</option>
          </select>
        </Field>
        <Field label="Вознаграждение, ₽ (может быть 0)"><input type="number" className="input" value={f.reward} onChange={set('reward')} /></Field>
        <Field label="Статус">
          <select className="input" value={f.status} onChange={set('status')}>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}
          </select>
        </Field>
      </div>
      <div className="mt-4"><Field label="Описание">
        <textarea className="input" rows={2} value={f.description || ''} onChange={set('description')} /></Field></div>
      <div className="mt-3"><Field label="Комментарий">
        <input className="input" value={f.comment || ''} onChange={set('comment')} /></Field></div>
      <div className="mt-6 flex justify-end gap-2"><button className="btn" onClick={save}>Сохранить</button></div>
    </div>
  );
}

/* ---------- Массовое создание задач по собраниям ---------- */

function BulkTaskModal(props: { open: boolean; onClose: () => void; onSaved: (n: number) => void }) {
  const [meetings, setMeetings] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [wts, setWts] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [assign, setAssign] = useState<Record<number, { employee_id: string; wt: string; title: string; pct: string }[]>>({});
  const [f, setF] = useState({ title: '', description: '', due_date: '', priority: 'normal', reward: '', comment: '' });
  const [err, setErr] = useState('');
  const [okMsg, setOkMsg] = useState('');
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (!props.open) return;
    setErr(''); setOkMsg(''); setSel(new Set()); setAssign({}); setSearch('');
    setF({ title: '', description: '', due_date: '', priority: 'normal', reward: '', comment: '' });
    api.get('/meetings?per_page=500').then((d: any) => setMeetings(d.items)).catch(() => {});
    api.get('/employees?per_page=500').then((d: any) => setEmployees(d.items)).catch(() => {});
    api.get('/works/types').then((d: any) => setWts(d.items)).catch(() => {});
  }, [props.open]);

  const filtered = meetings.filter((m: any) =>
    !search.trim() || (m.house_address + ' ' + m.title + ' ' + m.date).toLowerCase().includes(search.toLowerCase()));

  function toggleMeeting(id: number) {
    const s = new Set(sel);
    if (s.has(id)) { s.delete(id); } else { s.add(id); setAssign({ ...assign, [id]: assign[id] || [] }); }
    setSel(s);
  }
  function updEntry(mid: number, idx: number, patch: any) {
    const cur = (assign[mid] || []).map((e, i) => i === idx ? { ...e, ...patch } : e);
    setAssign({ ...assign, [mid]: cur });
  }
  function pickWt(mid: number, idx: number, v: string) {
    if (v === 'custom') { updEntry(mid, idx, { wt: 'custom', title: '', pct: '' }); return; }
    const w = wts.find((x: any) => String(x.id) === v);
    if (w) updEntry(mid, idx, { wt: v, title: w.name, pct: String(w.percent) });
    else updEntry(mid, idx, { wt: '', title: '', pct: '' });
  }
  function addEntry(mid: number) {
    setAssign({ ...assign, [mid]: [...(assign[mid] || []), { employee_id: '', wt: '', title: '', pct: '' }] });
  }
  function delEntry(mid: number, idx: number) {
    setAssign({ ...assign, [mid]: (assign[mid] || []).filter((_, i) => i !== idx) });
  }
  function allEmployeesToAll() {
    const next: Record<number, { employee_id: string; wt: string; title: string; pct: string }[]> = {};
    for (const id of Array.from(sel)) {
      next[id] = employees.map((e: any) => ({ employee_id: String(e.id), wt: '', title: '', pct: '' }));
    }
    setAssign(next);
  }
  function clearEmployeesAll() {
    const next: Record<number, any[]> = {};
    for (const id of Array.from(sel)) next[id] = [];
    setAssign(next);
  }

  async function save() {
    setErr(''); setOkMsg('');
    if (!f.title.trim()) { setErr('Укажите название задачи'); return; }
    if (!sel.size) { setErr('Выберите хотя бы одно собрание'); return; }
    setBusy(true);
    try {
      const wtName = (v: string) => { const w = wts.find((x: any) => String(x.id) === v); return w ? w.name : ''; };
      const assignments = Array.from(sel).map((id) => ({
        meeting_id: id,
        employees: (assign[id] || [])
          .filter((e) => e.employee_id && ((e.wt && e.wt !== 'custom') || e.title))
          .map((e) => ({
            employee_id: e.employee_id,
            title: e.wt && e.wt !== 'custom' ? wtName(e.wt) : e.title,
            percent: e.pct !== '' ? Number(e.pct) : undefined,
          })),
      }));
      const res: any = await api.post('/tasks/bulk', { ...f, assignments });
      setOkMsg('Создано задач: ' + res.created);
      props.onSaved(res.created);
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <Modal open={props.open} title="Задача на несколько собраний" onClose={props.onClose} wide>
      <div>
        <ErrorBanner message={err} />
        {okMsg && <div className="mb-3 rounded-lg bg-emerald-50 text-emerald-700 px-4 py-2 text-sm">{okMsg}</div>}
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Название задачи *"><input className="input" value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Срок выполнения"><input type="date" className="input" value={f.due_date}
            onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field>
          <Field label="Приоритет">
            <select className="input" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
              <option value="low">Низкий</option><option value="normal">Обычный</option>
              <option value="high">Высокий</option><option value="urgent">Срочный</option>
            </select>
          </Field>
          <Field label="Сумма для своей задачи (без вида работы), ₽ — делится между исполнителями">
            <input type="number" className="input" value={f.reward} onChange={(e) => setF({ ...f, reward: e.target.value })} />
          </Field>
        </div>
        <div className="mt-3"><Field label="Описание">
          <textarea className="input" rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>

        <div className="mt-5 flex items-center justify-between gap-2">
          <label className="label !mb-0">Собрания ({sel.size} выбрано)</label>
          <div className="flex gap-2">
            <button type="button" className="text-xs text-blue-600 hover:underline" onClick={allEmployeesToAll}>
              всем собраниям: все сотрудники
            </button>
            <button type="button" className="text-xs text-slate-500 hover:underline" onClick={clearEmployeesAll}>
              снять сотрудников
            </button>
          </div>
        </div>
        <input className="input mt-2" placeholder="Поиск собрания по адресу или названию…"
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="mt-2 border border-slate-200 rounded-lg max-h-80 overflow-y-auto divide-y divide-slate-100">
          {filtered.map((m: any) => (
            <div key={m.id} className="px-3 py-2 hover:bg-slate-50">
              <label className="flex items-center gap-3 cursor-pointer text-sm">
                <input type="checkbox" checked={sel.has(m.id)} onChange={() => toggleMeeting(m.id)} />
                <span className="font-medium">{m.house_address || '—'}</span>
                <span className="text-slate-400 text-xs">{fmtDate(m.date)}{m.time ? ' ' + m.time : ''}{m.title ? ' · ' + m.title : ''}</span>
              </label>
              {sel.has(m.id) && (
                <div className="mt-2 ml-7 space-y-1.5">
                  {(assign[m.id] || []).map((en, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select className="input !w-56 !py-1 !text-xs" value={en.wt}
                        onChange={(e) => pickWt(m.id, idx, e.target.value)}>
                        <option value="">— вид работы —</option>
                        {wts.map((w: any) => <option key={w.id} value={w.id}>{w.name} · {w.percent}%</option>)}
                        <option value="custom">✍ Своя задача</option>
                      </select>
                      {en.wt === 'custom' && (
                        <input className="input !py-1 !text-xs flex-1" placeholder="Название задачи"
                          value={en.title} onChange={(e) => updEntry(m.id, idx, { title: e.target.value })} />
                      )}
                      {en.wt && en.wt !== 'custom' && (
                        <div className="flex items-center gap-1 shrink-0">
                          <input type="number" className="input !w-16 !py-1 !text-xs" title="Процент (можно изменить)"
                            value={en.pct} onChange={(e) => updEntry(m.id, idx, { pct: e.target.value })} />
                          <span className="text-xs text-slate-400">%</span>
                        </div>
                      )}
                      <select className="input !w-44 !py-1 !text-xs" value={en.employee_id}
                        onChange={(e) => updEntry(m.id, idx, { employee_id: e.target.value })}>
                        <option value="">— сотрудник —</option>
                        {employees.map((emp: any) => <option key={emp.id} value={emp.id}>{emp.full_name}</option>)}
                      </select>
                      <button type="button" className="text-rose-500 text-xs hover:underline"
                        onClick={() => delEntry(m.id, idx)}>удалить</button>
                    </div>
                  ))}
                  <button type="button" className="text-xs text-blue-600 hover:underline"
                    onClick={() => addEntry(m.id)}>+ Добавить сотрудника/задачу</button>
                </div>
              )}
            </div>
          ))}
          {filtered.length === 0 && <div className="p-3 text-sm text-slate-400">Собрания не найдены</div>}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Выбирайте вид работы — процент вознаграждения подставится сам (процент от стоимости собрания),
          и его можно поправить вручную. Одну работу можно дать нескольким сотрудникам — сумма разделится.
          У каждого собрания свой набор сотрудников и задач.
        </p>

        <div className="mt-6 flex justify-end gap-2">
          <button className="btn" disabled={busy} onClick={save}>{busy ? 'Создание…' : 'Создать задачи'}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Основная страница ---------- */

export default function Tasks() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [employees, setEmployees] = useState<any[]>([]);
  const [openEmp, setOpenEmp] = useState<number | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [err, setErr] = useState('');

  const q = params.get('q') || '';
  const status = params.get('status') || '';
  const assignee_id = params.get('assignee_id') || '';
  const meeting_id = params.get('meeting_id') || '';

  const load = useCallback(() => {
    setErr('');
    const sp = new URLSearchParams({ q, status, assignee_id, meeting_id, per_page: '1000' });
    api.get('/tasks?' + sp.toString()).then(setData).catch((e) => setErr(e.message));
  }, [q, status, assignee_id, meeting_id]);
  useEffect(load, [load]);
  useEffect(() => { api.get('/employees?per_page=500').then((d: any) => setEmployees(d.items)).catch(() => {}); }, []);

  const items = data ? data.items : [];
  const doneCount = items.filter((t: any) => t.status === 'completed').length;

  // группировка по сотрудникам
  const groups: { key: number; name: string; tasks: any[] }[] = [];
  const byKey: Record<number, any[]> = {};
  for (const t of items) {
    const k = t.assignee_id || 0;
    if (!byKey[k]) { byKey[k] = []; }
    byKey[k].push(t);
  }
  for (const e of employees) {
    if (byKey[e.id]) groups.push({ key: e.id, name: e.full_name, tasks: byKey[e.id] });
    if (byKey[0] && e === employees[employees.length - 1]) groups.push({ key: 0, name: 'Без исполнителя', tasks: byKey[0] });
  }
  if (byKey[0] && employees.length === 0) groups.push({ key: 0, name: 'Без исполнителя', tasks: byKey[0] });

  function removeTask(t: any) {
    if (!confirmDialog('Удалить задачу «' + t.title + '»?')) return;
    api.del('/tasks/' + t.id).then(load).catch((e) => setErr(e.message));
  }

  function complete(t: any) {
    if (!window.confirm('Отметить задачу как выполненную? Будет начислено вознаграждение ' + fmtMoney(t.reward) + '.')) return;
    api.post('/tasks/' + t.id + '/complete', {}).then(load).catch((e) => setErr(e.message));
  }

  function toggleCheck(id: number) {
    const s = new Set(checked);
    if (s.has(id)) s.delete(id); else s.add(id);
    setChecked(s);
  }

  async function bulkComplete(ids: number[]) {
    if (!ids.length) return;
    if (!confirmDialog('Отметить выполненными задач: ' + ids.length + '? Будут начислены вознаграждения.')) return;
    setErr('');
    try {
      await api.post('/tasks/bulk-complete', { ids });
      setChecked(new Set());
      load();
    } catch (e: any) { setErr(e.message); }
  }

  const empTasks = openEmp !== null ? (byKey[openEmp] || []) : [];
  const empName = openEmp !== null ? (groups.find((g) => g.key === openEmp)?.name || '') : '';
  const empOpen = empTasks.filter((t: any) => t.status !== 'completed' && t.status !== 'canceled');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Задачи</h1>
          <p className="text-sm text-slate-400">Контроль выполнения задач по сотрудникам</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setBulk(true)}>⚡ Задача на несколько собраний</button>
          <button className="btn" onClick={() => setOpen(true)}>+ Добавить задачу</button>
        </div>
      </div>

      <ErrorBanner message={err} />

      <div className="grid grid-cols-3 gap-4">
        <StatCard icon="🗂" label="Всего задач" value={String(data ? data.total : '…')} tone="blue" />
        <StatCard icon="✅" label="Выполнено" value={String(doneCount)} tone="green" />
        <StatCard icon="⏳" label="Открытых" value={String(data ? data.total - doneCount : '…')} tone="amber" />
      </div>

      {/* Карточки сотрудников */}
      <Card>
        <h3 className="font-semibold mb-3">Задачи по сотрудникам</h3>
        {groups.length ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {groups.map((g) => {
              const openN = g.tasks.filter((t: any) => t.status !== 'completed' && t.status !== 'canceled').length;
              const active = openEmp === g.key;
              return (
                <button key={g.key} onClick={() => { setOpenEmp(active ? null : g.key); setChecked(new Set()); }}
                  className={'text-left rounded-xl border p-4 transition hover:shadow ' +
                    (active ? 'border-blue-500 bg-blue-50/60' : 'border-slate-200 bg-white')}>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-semibold shrink-0">
                      {(g.name || '?').slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium truncate">{g.name}</div>
                      <div className="text-xs text-slate-400">
                        Задач: {g.tasks.length} · открытых: <b className={openN ? 'text-amber-600' : 'text-emerald-600'}>{openN}</b>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : <Empty text={data && data.total ? '' : 'Задач пока нет'} />}
        {data && data.total && !groups.length && <Empty text="Нет задач с исполнителями" />}
      </Card>

      {/* Задачи выбранного сотрудника */}
      {openEmp !== null && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-semibold">Задачи: {empName} ({empTasks.length})</h3>
            <div className="flex gap-2">
              {checked.size > 0 && (
                <button className="btn" onClick={() => bulkComplete(Array.from(checked))}>
                  ✅ Выполнить выбранные ({checked.size})
                </button>
              )}
              {empOpen.length > 0 && (
                <button className="btn-secondary" onClick={() => bulkComplete(empOpen.map((t: any) => t.id))}>
                  ✅ Выполнить все ({empOpen.length})
                </button>
              )}
              <button className="btn-secondary" onClick={() => { setOpenEmp(null); setChecked(new Set()); }}>Закрыть</button>
            </div>
          </div>
          <ul className="divide-y divide-slate-100">
            {empTasks.map((t: any) => (
              <li key={t.id} className="py-2.5 flex items-center gap-3">
                {t.status !== 'completed' && t.status !== 'canceled' && (
                  <input type="checkbox" checked={checked.has(t.id)} onChange={() => toggleCheck(t.id)} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{t.title}</div>
                  <div className="text-xs text-slate-400">
                    {t.house_address && <Link className="text-blue-600" to={'/houses/' + t.house_id}>{t.house_address}</Link>}
                    {t.meeting_id && <span> · <Link className="text-blue-600" to={'/meetings/' + t.meeting_id}>собрание №{t.meeting_id}</Link></span>}
                    {t.due_date ? ' · срок ' + fmtDate(t.due_date) : ''}
                    {' · ' + fmtMoney(t.reward)}
                  </div>
                </div>
                <Badge kind="task" value={t.status} />
                {t.status !== 'completed' && t.status !== 'canceled' && (
                  <button className="btn-secondary !py-1 !px-3 text-xs" onClick={() => complete(t)}>Выполнить</button>
                )}
                <button className="text-rose-500 text-xs hover:underline" onClick={() => removeTask(t)}>удалить</button>
              </li>
            ))}
          </ul>
          {empTasks.length === 0 && <Empty text="У сотрудника нет задач" />}
        </Card>
      )}

      {/* Все задачи (таблица) */}
      <Card className="!p-0 overflow-x-auto">
        <div className="flex flex-wrap gap-2 p-4">
          <input className="input !w-56" placeholder="Поиск…" defaultValue={q}
            onKeyDown={(e: any) => { if (e.key === 'Enter') setParams({ q: e.target.value, status, assignee_id, meeting_id }); }} />
          <select className="input !w-44" value={status} onChange={(e) => setParams({ q, status: e.target.value, assignee_id, meeting_id })}>
            <option value="">Все статусы</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}
          </select>
          <select className="input !w-52" value={assignee_id} onChange={(e) => setParams({ q, status, assignee_id: e.target.value, meeting_id })}>
            <option value="">Все исполнители</option>
            {employees.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
        </div>
        <table className="w-full min-w-[860px]">
          <thead><tr>
            <th className="table-th">Задача</th><th className="table-th">Дом / Собрание</th>
            <th className="table-th">Исполнитель</th><th className="table-th">Срок</th>
            <th className="table-th">Приоритет</th><th className="table-th">Вознагр.</th>
            <th className="table-th">Статус</th><th className="table-th">Действия</th>
          </tr></thead>
          <tbody>
            {items.map((t: any) => (
              <tr key={t.id} className="hover:bg-slate-50">
                <td className="table-td font-medium">{t.title}</td>
                <td className="table-td text-xs">
                  {t.house_address && <Link className="text-blue-600" to={'/houses/' + t.house_id}>{t.house_address}</Link>}
                  {t.meeting_id && <span> · <Link className="text-blue-600" to={'/meetings/' + t.meeting_id}>собрание №{t.meeting_id}</Link></span>}
                  {!t.house_address && !t.meeting_id && '—'}
                </td>
                <td className="table-td">{t.assignee_name || '—'}</td>
                <td className="table-td">{t.due_date ? fmtDate(t.due_date) : '—'}</td>
                <td className="table-td"><Badge kind="priority" value={t.priority} /></td>
                <td className="table-td">{fmtMoney(t.reward)}</td>
                <td className="table-td"><Badge kind="task" value={t.status} /></td>
                <td className="table-td">
                  <div className="flex items-center gap-2">
                    {t.status !== 'completed' && t.status !== 'canceled' && (
                      <button className="btn-secondary !py-1 !px-3 text-xs" onClick={() => complete(t)}>Выполнить</button>
                    )}
                    <button className="text-rose-500 text-xs hover:underline" onClick={() => removeTask(t)}>удалить</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 && <Empty text="Задачи не найдены" />}
      </Card>

      <Modal open={open} title="Добавить задачу" onClose={() => setOpen(false)} wide>
        <TaskForm initial={null} onSaved={() => { setOpen(false); load(); }} />
      </Modal>

      <BulkTaskModal open={bulk} onClose={() => setBulk(false)} onSaved={(n: number) => { setBulk(false); load(); alert('Создано задач: ' + n); }} />
    </div>
  );
}
