import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, fmtMoney, fmtDate } from '../api';
import { Card, Modal, Badge, Field, ErrorBanner, Empty } from '../ui';

export function MeetingForm(props: { initial?: any; onSaved: () => void }) {
  const [houses, setHouses] = useState<any[]>([]);
  const [types, setTypes] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [f, setF] = useState(props.initial || { title: '', house_id: '', type_id: '', date: '', time: '',
    gzhi_date: '', cost: '', comment: '', responsible_id: '', status: 'scheduled', employee_ids: [] as number[] });
  const [err, setErr] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  React.useEffect(() => {
    api.get('/houses?per_page=1000').then((d: any) => setHouses(d.items)).catch(() => {});
    api.get('/meeting-types').then((d: any) => setTypes(d.items)).catch(() => {});
    api.get('/employees').then((d: any) => setEmployees(d.items)).catch(() => {});
  }, []);

  function toggleEmp(id: number) {
    const ids = f.employee_ids.includes(id)
      ? f.employee_ids.filter((x: number) => x !== id)
      : [...f.employee_ids, id];
    setF({ ...f, employee_ids: ids });
  }

  // Подстановка типовой стоимости вида собрания
  function pickType(e: any) {
    const tid = e.target.value;
    const t = types.find((x: any) => String(x.id) === tid);
    setF({ ...f, type_id: tid, cost: (t && t.default_price) ? String(t.default_price) : f.cost });
  }

  async function save() {
    setErr('');
    try {
      if (props.initial && props.initial.id) await api.put('/meetings/' + props.initial.id, f);
      else await api.post('/meetings', f);
      props.onSaved();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <div>
      <ErrorBanner message={err} />
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Название собрания"><input className="input" value={f.title} onChange={set('title')} placeholder="Например: Смена УК" /></Field>
        <Field label="Дом (заказчик: УК дома) *">
          <select className="input" value={f.house_id} onChange={set('house_id')}>
            <option value="">— выберите дом —</option>
            {houses.map((h: any) => <option key={h.id} value={h.id}>{h.address}{h.company_name ? ' · ' + h.company_name : ''}</option>)}
          </select>
        </Field>
        <Field label="Тип собрания (стоимость подставится автоматически)">
          <select className="input" value={f.type_id} onChange={pickType}>
            <option value="">—</option>
            {types.map((t: any) => <option key={t.id} value={t.id}>{t.name}{t.default_price ? ' · ' + t.default_price + ' ₽' : ''}</option>)}
          </select>
        </Field>
        <Field label="Статус">
          <select className="input" value={f.status} onChange={set('status')}>
            <option value="scheduled">Запланировано</option>
            <option value="preparation">Подготовка</option>
            <option value="in_work">В работе</option>
            <option value="done">Проведено</option>
            <option value="completed">Завершено</option>
            <option value="canceled">Отменено</option>
          </select>
        </Field>
        <Field label="Дата проведения *"><input type="date" className="input" value={f.date} onChange={set('date')} /></Field>
        <Field label="Время"><input type="time" className="input" value={f.time || ''} onChange={set('time')} /></Field>
        <Field label="Дата сдачи в ГЖИ (для календаря)"><input type="date" className="input" value={f.gzhi_date || ''} onChange={set('gzhi_date')} /></Field>
        <Field label="Стоимость, ₽"><input type="number" className="input" value={f.cost} onChange={set('cost')} /></Field>
        <Field label="Ответственный">
          <select className="input" value={f.responsible_id} onChange={set('responsible_id')}>
            <option value="">—</option>
            {employees.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
        </Field>
      </div>
      <div className="mt-4">
        <label className="label">Участники команды</label>
        <div className="flex flex-wrap gap-2">
          {employees.map((e: any) => (
            <button type="button" key={e.id} onClick={() => toggleEmp(e.id)}
              className={'px-3 py-1.5 rounded-full text-xs font-medium border ' +
                (f.employee_ids.includes(e.id)
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200')}>
              {e.full_name}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4"><Field label="Комментарий">
        <textarea className="input" rows={2} value={f.comment || ''} onChange={set('comment')} /></Field></div>
      <div className="mt-6 flex justify-end gap-2"><button className="btn" onClick={save}>Сохранить</button></div>
    </div>
  );
}

export default function Meetings() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [types, setTypes] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const nav = useNavigate();

  const q = params.get('q') || '';
  const status = params.get('status') || '';
  const result = params.get('result') || '';
  const type_id = params.get('type_id') || '';
  const date_from = params.get('date_from') || '';
  const date_to = params.get('date_to') || '';
  const page = parseInt(params.get('page') || '1');

  const load = useCallback(() => {
    setErr('');
    const sp = new URLSearchParams({ q, status, result, type_id, date_from, date_to, page: String(page) });
    api.get('/meetings?' + sp.toString()).then(setData).catch((e) => setErr(e.message));
  }, [q, status, result, type_id, date_from, date_to, page]);
  useEffect(load, [load]);
  useEffect(() => { api.get('/meeting-types').then((d: any) => setTypes(d.items)).catch(() => {}); }, []);

  const setP = (k: string, v: string) => {
    const next: any = { q, status, result, type_id, date_from, date_to, page: '1' };
    next[k] = v;
    setParams(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Собрания</h1>
          <p className="text-sm text-slate-400">Планирование и результаты</p>
        </div>
        <button className="btn" onClick={() => setOpen(true)}>+ Добавить собрание</button>
      </div>

      <ErrorBanner message={err} />

      <Card className="!p-0 overflow-x-auto">
        <div className="flex flex-wrap gap-2 p-4">
          <input className="input !w-56" placeholder="Поиск…" defaultValue={q}
            onKeyDown={(e: any) => { if (e.key === 'Enter') setP('q', e.target.value); }} />
          <select className="input !w-40" value={status} onChange={(e) => setP('status', e.target.value)}>
            <option value="">Все статусы</option>
            <option value="scheduled">Запланировано</option>
            <option value="preparation">Подготовка</option>
            <option value="in_work">В работе</option>
            <option value="done">Проведено</option>
            <option value="completed">Завершено</option>
            <option value="canceled">Отменено</option>
          </select>
          <select className="input !w-40" value={result} onChange={(e) => setP('result', e.target.value)}>
            <option value="">Все результаты</option>
            <option value="success">Успешные</option>
            <option value="failure">Неуспешные</option>
          </select>
          <select className="input !w-52" value={type_id} onChange={(e) => setP('type_id', e.target.value)}>
            <option value="">Все типы</option>
            {types.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <input type="date" className="input !w-40" value={date_from} onChange={(e) => setP('date_from', e.target.value)} />
          <input type="date" className="input !w-40" value={date_to} onChange={(e) => setP('date_to', e.target.value)} />
        </div>
        <table className="w-full min-w-[900px]">
          <thead><tr>
            <th className="table-th">Дата</th><th className="table-th">Дом</th><th className="table-th">Тип</th>
            <th className="table-th">Стоимость</th><th className="table-th">Долг</th>
            <th className="table-th">ГЖИ</th><th className="table-th">Ответственный</th>
            <th className="table-th">Статус</th><th className="table-th">Результат</th>
          </tr></thead>
          <tbody>
            {data && data.items.map((m: any) => (
              <tr key={m.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => nav('/meetings/' + m.id)}>
                <td className="table-td">{fmtDate(m.date)}</td>
                <td className="table-td font-medium">{m.house_address}</td>
                <td className="table-td">{m.type_name || '—'}</td>
                <td className="table-td">{fmtMoney(m.cost)}</td>
                <td className={'table-td ' + (m.debt > 0 ? 'text-rose-600' : 'text-slate-400')}>{fmtMoney(m.debt)}</td>
                <td className="table-td">{fmtDate(m.gzhi_date) || '—'}</td>
                <td className="table-td">{m.responsible_name || '—'}</td>
                <td className="table-td"><Badge kind="meeting" value={m.status} /></td>
                <td className="table-td"><Badge kind="result" value={m.result} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 && <Empty text="Собрания не найдены" />}
        {data && data.total > data.per_page && (
          <div className="flex items-center gap-2 p-4 text-sm">
            <span className="text-slate-400">Страница {page} из {Math.ceil(data.total / data.per_page)}</span>
            {page > 1 && <button className="btn-secondary" onClick={() => setParams({ q, status, result, type_id, date_from, date_to, page: String(page - 1) })}>←</button>}
            {page < Math.ceil(data.total / data.per_page) && <button className="btn-secondary" onClick={() => setParams({ q, status, result, type_id, date_from, date_to, page: String(page + 1) })}>→</button>}
          </div>
        )}
      </Card>

      <Modal open={open} title="Добавить собрание" onClose={() => setOpen(false)} wide>
        <MeetingForm initial={null} onSaved={() => { setOpen(false); load(); }} />
      </Modal>
    </div>
  );
}
