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
    api.get('/meetings?per_page=200').then((d: any) => setMeetings(d.items)).catch(() => {});
    api.get('/employees').then((d: any) => setEmployees(d.items)).catch(() => {});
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
            {houses.map((h: any) => <option key={h.id} value={h.id}>{h.address}</option>)}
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

export default function Tasks() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');

  const q = params.get('q') || '';
  const status = params.get('status') || '';
  const assignee_id = params.get('assignee_id') || '';
  const meeting_id = params.get('meeting_id') || '';
  const [employees, setEmployees] = useState<any[]>([]);

  const load = useCallback(() => {
    setErr('');
    const sp = new URLSearchParams({ q, status, assignee_id, meeting_id });
    api.get('/tasks?' + sp.toString()).then(setData).catch((e) => setErr(e.message));
  }, [q, status, assignee_id, meeting_id]);
  useEffect(load, [load]);
  useEffect(() => { api.get('/employees').then((d: any) => setEmployees(d.items)).catch(() => {}); }, []);

  const items = data ? data.items : [];
  const doneCount = items.filter((t: any) => t.status === 'completed').length;

  function removeTask(t: any) {
    if (!confirmDialog('Удалить задачу «' + t.title + '»?')) return;
    api.del('/tasks/' + t.id).then(load).catch((e) => setErr(e.message));
  }

  function complete(t: any) {
    if (!window.confirm('Отметить задачу как выполненную? Будет начислено вознаграждение ' + fmtMoney(t.reward) + '.')) return;
    api.post('/tasks/' + t.id + '/complete', {}).then(load).catch((e) => setErr(e.message));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Задачи</h1>
          <p className="text-sm text-slate-400">Контроль выполнения задач</p>
        </div>
        <button className="btn" onClick={() => setOpen(true)}>+ Добавить задачу</button>
      </div>

      <ErrorBanner message={err} />

      <div className="grid grid-cols-3 gap-4">
        <StatCard icon="🗂" label="Всего задач" value={String(data ? data.total : '…')} tone="blue" />
        <StatCard icon="✅" label="Выполнено" value={String(doneCount)} tone="green" />
        <StatCard icon="⏳" label="Открытых" value={String(data ? data.total - doneCount : '…')} tone="amber" />
      </div>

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
    </div>
  );
}
","uri":"repo://nagibatorartem3000/LR_1-2/sha/368f53ce715fdfdc44eaec8cae41a6a3ce4a5fb0/contents/frontend/src/pages/Tasks.tsx"},"type":"resource"}]}}