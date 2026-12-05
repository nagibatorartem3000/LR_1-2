import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, fmtMoney } from '../api';
import { Card, Modal, Field, ErrorBanner, Empty, confirmDialog } from '../ui';

const EMPTY = { full_name: '', phone: '', position: '', comment: '', active: true };

export default function Employees() {
  const [data, setData] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const [f, setF] = useState(EMPTY);
  const nav = useNavigate();

  const load = useCallback(() => {
    api.get('/employees').then(setData).catch((e) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  function removeEmployee(e: any) {
    if (!confirmDialog('Удалить сотрудника «' + e.full_name + '»? Если у него есть история работы, он будет помечен неактивным.')) return;
    api.del('/employees/' + e.id).then(load).catch((err) => setErr(err.message));
  }

  async function save() {
    setErr('');
    try { await api.post('/employees', f); setOpen(false); setF(EMPTY); load(); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Сотрудники</h1>
          <p className="text-sm text-slate-400">Команда и статистика работы</p>
        </div>
        <button className="btn" onClick={() => setOpen(true)}>+ Добавить сотрудника</button>
      </div>
      <ErrorBanner message={err} />

      <Card className="!p-0 overflow-x-auto">
        <table className="w-full min-w-[720px]">
          <thead><tr>
            <th className="table-th">ФИО</th><th className="table-th">Телефон</th><th className="table-th">Должность</th>
            <th className="table-th">Собраний</th><th className="table-th">Задач выполнено</th>
            <th className="table-th">Вознаграждение</th><th className="table-th">Статус</th><th className="table-th"></th>
          </tr></thead>
          <tbody>
            {data && data.items.map((e: any) => (
              <tr key={e.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => nav('/employees/' + e.id)}>
                <td className="table-td font-medium text-blue-600">{e.full_name}</td>
                <td className="table-td">{e.phone || '—'}</td>
                <td className="table-td">{e.position || '—'}</td>
                <td className="table-td">{e.meetings_count}</td>
                <td className="table-td">{e.tasks_done}</td>
                <td className="table-td">{fmtMoney(e.rewards)}</td>
                <td className="table-td">
                  <span className={'badge ' + (e.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
                    {e.active ? 'Активен' : 'Неактивен'}</span>
                </td>
                <td className="table-td text-right">
                  <button className="text-rose-500 text-xs hover:underline"
                    onClick={(ev) => { ev.stopPropagation(); removeEmployee(e); }}>удалить</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 && <Empty text="Сотрудников пока нет" />}
      </Card>

      <Modal open={open} title="Добавить сотрудника" onClose={() => setOpen(false)}>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="ФИО *"><input className="input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
          <Field label="Телефон"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Должность"><input className="input" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
          <Field label="Комментарий"><input className="input" value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end"><button className="btn" onClick={save}>Сохранить</button></div>
      </Modal>
    </div>
  );
}
","uri":"repo://nagibatorartem3000/LR_1-2/sha/368f53ce715fdfdc44eaec8cae41a6a3ce4a5fb0/contents/frontend/src/pages/Employees.tsx"},"type":"resource"}]}}