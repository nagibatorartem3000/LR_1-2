import React, { useEffect, useState, useCallback } from 'react';
import { api, fmtMoney } from '../api';
import { Card, Modal, Field, ErrorBanner, OkBanner, Empty } from '../ui';

export default function Works() {
  const [types, setTypes] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [edit, setEdit] = useState<any>(null);
  const [apply, setApply] = useState<any>(null);

  const load = useCallback(() => {
    api.get('/works/types').then((d: any) => setTypes(d.items)).catch((e) => setErr(e.message));
    api.get('/meetings?per_page=200').then((d: any) => setMeetings(d.items)).catch(() => {});
    api.get('/employees').then((d: any) => setEmployees(d.items)).catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function saveType(f: any) {
    setErr(''); setOk('');
    try {
      if (f.id) await api.put('/works/types/' + f.id, f);
      else await api.post('/works/types', f);
      setEdit(null);
      setOk('Вид работы сохранён');
      load();
    } catch (e: any) { setErr(e.message); }
  }

  async function applyWorks(f: any) {
    setErr(''); setOk('');
    try {
      const r = await api.post('/works/apply', f);
      setApply(null);
      setOk('Создано задач: ' + r.created);
      load();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Виды работ</h1>
          <p className="text-sm text-slate-400">Процент вознаграждения от стоимости собрания и массовое назначение</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setApply({ work_type_ids: [], meeting_ids: [], employee_id: '', employee_ids: [], override_reward: '', override_percent: '' })}>
            📌 Назначить работы на собрания
          </button>
          <button className="btn" onClick={() => setEdit({ name: '', percent: '', comment: '' })}>+ Добавить вид работы</button>
        </div>
      </div>

      <ErrorBanner message={err} />
      <OkBanner message={ok} />

      <Card className="!p-0 overflow-x-auto">
        <table className="w-full min-w-[600px]">
          <thead><tr><th className="table-th">Название работы</th><th className="table-th">Процент от собрания</th>
            <th className="table-th">Комментарий</th><th className="table-th">Действия</th></tr></thead>
          <tbody>
            {types.map((w: any) => (
              <tr key={w.id} className="hover:bg-slate-50">
                <td className="table-td font-medium">{w.name}</td>
                <td className="table-td">{w.percent}%</td>
                <td className="table-td">{w.comment || '—'}</td>
                <td className="table-td">
                  <button className="btn-secondary !py-1 !px-3 text-xs" onClick={() => setEdit(w)}>Изменить</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {types.length === 0 && <Empty text="Видов работ пока нет. Добавьте первый, например «Обход квартир — 5%»" />}
      </Card>

      <Modal open={!!edit} title={edit && edit.id ? 'Изменить вид работы' : 'Добавить вид работы'} onClose={() => setEdit(null)}>
        {edit && (
          <div>
            <Field label="Название работы *"><input className="input" value={edit.name}
              onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <div className="mt-3"><Field label="Процент вознаграждения от стоимости собрания (%)">
              <input type="number" step="0.5" className="input" value={edit.percent}
                onChange={(e) => setEdit({ ...edit, percent: e.target.value })} /></Field></div>
            <div className="mt-3"><Field label="Комментарий"><input className="input" value={edit.comment || ''}
              onChange={(e) => setEdit({ ...edit, comment: e.target.value })} /></Field></div>
            <div className="mt-4 flex justify-end"><button className="btn" onClick={() => saveType(edit)}>Сохранить</button></div>
          </div>
        )}
      </Modal>

      <Modal open={!!apply} title="Назначить работы на несколько собраний" onClose={() => setApply(null)} wide>
        {apply && (
          <div>
            <Field label="Виды работы (можно несколько) *">
              <div className="flex flex-wrap gap-2">
                {types.map((w: any) => (
                  <button type="button" key={w.id}
                    className={'px-3 py-1.5 rounded-full text-xs font-medium border ' +
                      (apply.work_type_ids.includes(w.id)
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-600 border-slate-200')}
                    onClick={() => setApply({ ...apply, work_type_ids:
                      apply.work_type_ids.includes(w.id)
                        ? apply.work_type_ids.filter((x: number) => x !== w.id)
                        : [...apply.work_type_ids, w.id] })}>
                    {w.name} ({w.percent}%)
                  </button>
                ))}
              </div>
            </Field>
            <div className="mt-4"><Field label="Собрания (можно несколько) *">
              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 p-2 space-y-1">
                {meetings.map((m: any) => (
                  <label key={m.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={apply.meeting_ids.includes(m.id)}
                      onChange={() => setApply({ ...apply, meeting_ids:
                        apply.meeting_ids.includes(m.id)
                          ? apply.meeting_ids.filter((x: number) => x !== m.id)
                          : [...apply.meeting_ids, m.id] })} />
                    №{m.id} · {m.date} · {m.house_address} · {fmtMoney(m.cost)}
                  </label>
                ))}
              </div>
            </Field></div>
            <div className="mt-4"><Field label="Исполнители (можно несколько — вознаграждение разделится поровну)">
              <div className="flex flex-wrap gap-2">
                {employees.map((e: any) => (
                  <button type="button" key={e.id}
                    className={'px-3 py-1.5 rounded-full text-xs font-medium border ' +
                      (apply.employee_ids.includes(e.id)
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-600 border-slate-200')}
                    onClick={() => setApply({ ...apply, employee_ids:
                      apply.employee_ids.includes(e.id)
                        ? apply.employee_ids.filter((x: number) => x !== e.id)
                        : [...apply.employee_ids, e.id] })}>
                    {e.full_name}
                  </button>
                ))}
              </div>
              {apply.employee_ids.length > 1 && (
                <p className="text-xs text-emerald-600 mt-2">
                  Сумма вида работы разделится поровну между {apply.employee_ids.length} исполнителями.
                </p>
              )}
            </Field></div>
            <div className="mt-4 grid sm:grid-cols-2 gap-4">
              <Field label="Своя сумма, ₽ (вместо процента)">
                <input type="number" className="input" value={apply.override_reward}
                  onChange={(e) => setApply({ ...apply, override_reward: e.target.value })} />
              </Field>
              <Field label="Свой процент, % (вместо типового)">
                <input type="number" step="0.5" className="input" value={apply.override_percent}
                  onChange={(e) => setApply({ ...apply, override_percent: e.target.value })} />
              </Field>
            </div>
            <p className="text-xs text-slate-400 mt-2">По умолчанию вознаграждение = процент вида работы от стоимости собрания. Дубликаты одной работы по собранию не создаются.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setApply(null)}>Отмена</button>
              <button className="btn" onClick={() => applyWorks(apply)}>Создать задачи</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
