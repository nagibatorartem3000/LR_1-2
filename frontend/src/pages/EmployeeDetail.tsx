import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, fmtMoney, fmtDate } from '../api';
import { Card, Badge, Empty, ErrorBanner, Field, Modal, confirmDialog } from '../ui';

export default function EmployeeDetail() {
  const { id } = useParams();
  const [e, setE] = useState<any>(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const [period, setPeriod] = useState({ from: '', to: '' });

  const load = useCallback(() => {
    api.get('/employees/' + id + '?date_from=' + period.from + '&date_to=' + period.to)
      .then(setE).catch((er) => setErr(er.message));
  }, [id, period]);
  useEffect(load, [load]);

  if (err && !e) return <ErrorBanner message={err} />;
  if (!e) return <div className="text-slate-400 text-sm">Загрузка…</div>;
  const s = e.stats || {};

  async function saveEdit(f: any) {
    try { await api.put('/employees/' + id, f); setEdit(false); load(); }
    catch (er: any) { setErr(er.message); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/employees" className="text-sm text-blue-600 hover:underline">← Все сотрудники</Link>
          <h1 className="text-2xl font-semibold mt-1">{e.full_name}</h1>
          <p className="text-sm text-slate-400">{e.position || 'Должность не указана'} · {e.phone || ''}</p>
        </div>
        <button className="btn-secondary" onClick={() => setEdit(true)}>✏️ Редактировать</button>
      </div>

      <ErrorBanner message={err} />

      <Card className="!p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Период с"><input type="date" className="input !w-40" value={period.from}
            onChange={(ev) => setPeriod({ ...period, from: ev.target.value })} /></Field>
          <Field label="по"><input type="date" className="input !w-40" value={period.to}
            onChange={(ev) => setPeriod({ ...period, to: ev.target.value })} /></Field>
          <button className="btn-secondary" onClick={() => setPeriod({ from: '', to: '' })}>Сбросить</button>
        </div>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Card className="!p-4"><div className="text-2xl font-semibold">{s.meetings_count}</div><div className="text-xs text-slate-400">Собраний</div></Card>
        <Card className="!p-4"><div className="text-2xl font-semibold">{s.tasks_done}</div><div className="text-xs text-slate-400">Задач выполнено</div></Card>
        <Card className="!p-4"><div className="text-2xl font-semibold">{s.tasks_open}</div><div className="text-xs text-slate-400">Задач открыто</div></Card>
        <Card className="!p-4"><div className="text-2xl font-semibold">{fmtMoney(s.rewards)}</div><div className="text-xs text-slate-400">Вознаграждение</div></Card>
        <Card className="!p-4"><div className="text-2xl font-semibold">{s.conversion === null || s.conversion === undefined ? '—' : s.conversion + '%'}</div><div className="text-xs text-slate-400">Конверсия</div></Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="!p-0 overflow-x-auto">
          <div className="px-5 pt-5"><h3 className="font-semibold">Участие в собраниях</h3></div>
          <table className="w-full mt-3">
            <thead><tr><th className="table-th">Дата</th><th className="table-th">Дом</th>
              <th className="table-th">Статус</th><th className="table-th">Результат</th></tr></thead>
            <tbody>
              {s.meetings_list && s.meetings_list.map((m: any) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="table-td">{fmtDate(m.date)}</td>
                  <td className="table-td"><Link className="text-blue-600" to={'/meetings/' + m.id}>{m.house}</Link></td>
                  <td className="table-td"><Badge kind="meeting" value={m.status} /></td>
                  <td className="table-td"><Badge kind="result" value={m.result} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!s.meetings_list || s.meetings_list.length === 0) && <Empty text="Нет собраний за период" />}
        </Card>

        <Card className="!p-0 overflow-x-auto">
          <div className="px-5 pt-5"><h3 className="font-semibold">Задачи</h3></div>
          <table className="w-full mt-3">
            <thead><tr><th className="table-th">Задача</th><th className="table-th">Срок</th>
              <th className="table-th">Статус</th><th className="table-th">Вознагр.</th></tr></thead>
            <tbody>
              {s.tasks_list && s.tasks_list.map((t: any) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="table-td">{t.title}</td>
                  <td className="table-td">{t.due_date ? fmtDate(t.due_date) : '—'}</td>
                  <td className="table-td"><Badge kind="task" value={t.status} /></td>
                  <td className="table-td">{fmtMoney(t.reward)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(!s.tasks_list || s.tasks_list.length === 0) && <Empty text="Нет задач за период" />}
        </Card>
      </div>

      <Modal open={edit} title="Редактировать сотрудника" onClose={() => setEdit(false)}>
        <EmployeeEditForm employee={e} onSave={saveEdit} />
      </Modal>
    </div>
  );
}

function EmployeeEditForm(props: { employee: any; onSave: (f: any) => void }) {
  const [f, setF] = useState({ full_name: props.employee.full_name, phone: props.employee.phone || '',
    position: props.employee.position || '', comment: props.employee.comment || '',
    active: props.employee.active });
  return (
    <div>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="ФИО"><input className="input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
        <Field label="Телефон"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Должность"><input className="input" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
        <Field label="Статус">
          <select className="input" value={String(f.active)} onChange={(e) => setF({ ...f, active: e.target.value === 'true' })}>
            <option value="true">Активен</option>
            <option value="false">Неактивен</option>
          </select>
        </Field>
      </div>
      <div className="mt-4 flex justify-end"><button className="btn" onClick={() => props.onSave(f)}>Сохранить</button></div>
    </div>
  );
}
