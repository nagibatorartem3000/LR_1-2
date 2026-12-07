import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, fmtMoney, fmtDate } from '../api';
import { Card, Modal, Badge, Field, ErrorBanner, Empty, confirmDialog } from '../ui';

export function MeetingForm(props: { initial?: any; onSaved: () => void }) {
  const [houses, setHouses] = useState<any[]>([]);
  const [types, setTypes] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [f, setF] = useState(() => {
    const base: any = { title: '', house_id: '', type_id: '', date: '', time: '',
      gzhi_date: '', cost: '', comment: '', responsible_id: '', company_id: '',
      status: 'scheduled', employee_ids: [] as number[] };
    const ini = props.initial;
    if (ini && ini.id) {
      base.title = ini.title || '';
      base.house_id = ini.house_id ? String(ini.house_id) : '';
      base.type_id = ini.type_id ? String(ini.type_id) : '';
      base.date = ini.date || '';
      base.time = ini.time || '';
      base.gzhi_date = ini.gzhi_date || '';
      base.cost = ini.cost != null ? String(ini.cost) : '';
      base.comment = ini.comment || '';
      base.responsible_id = ini.responsible_id ? String(ini.responsible_id) : '';
      base.company_id = ini.company_id ? String(ini.company_id) : '';
      base.status = ini.db_status || ini.status || 'scheduled';
      base.employee_ids = (ini.employees || []).map((e: any) => e.id);
    }
    return base;
  });
  const [err, setErr] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  React.useEffect(() => {
    api.get('/houses?per_page=1000').then((d: any) => setHouses(d.items)).catch(() => {});
    api.get('/meeting-types').then((d: any) => setTypes(d.items)).catch(() => {});
    api.get('/employees').then((d: any) => setEmployees(d.items)).catch(() => {});
    api.get('/companies').then((d: any) => setCompanies(d.items)).catch(() => {});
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
        <Field label="Дом *">
          <select className="input" value={f.house_id} onChange={set('house_id')}>
            <option value="">— выберите дом —</option>
            {houses.map((h: any) => <option key={h.id} value={h.id}>{h.address_short || h.address}</option>)}
          </select>
        </Field>
        <Field label="Заказчик">
          <select className="input" value={f.company_id || ''} onChange={set('company_id')}>
            <option value="">— УК дома —</option>
            {companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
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
        <Field label="Время (кратно 30 минутам)"><input type="time" step={1800} className="input" value={f.time || ''} onChange={set('time')} /></Field>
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

function BulkMeetingModal(props: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [houses, setHouses] = useState<any[]>([]);
  const [types, setTypes] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [f, setF] = useState({ type_id: '', date: '', start_time: '18:00', cost: '',
    company_id: '', responsible_id: '', comment: '' });
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [durations, setDurations] = useState<Record<number, number>>({});
  const [err, setErr] = useState('');
  const [okMsg, setOkMsg] = useState('');

  React.useEffect(() => {
    if (!props.open) return;
    api.get('/houses?per_page=1000').then((d: any) => setHouses(d.items)).catch(() => {});
    api.get('/meeting-types').then((d: any) => setTypes(d.items)).catch(() => {});
    api.get('/employees').then((d: any) => setEmployees(d.items)).catch(() => {});
    api.get('/companies').then((d: any) => setCompanies(d.items)).catch(() => {});
  }, [props.open]);

  function toggleHouse(id: number) {
    const s = new Set(sel);
    if (s.has(id)) s.delete(id); else s.add(id);
    setSel(s);
  }
  const toggleAll = () => {
    if (sel.size === houses.length) setSel(new Set());
    else setSel(new Set(houses.map((h: any) => h.id)));
  };

  // Предпросмотр времён: у каждого собрания своя длительность (по умолчанию 30 мин)
  const times = (() => {
    const [hh, mm] = (f.start_time || '18:00').split(':').map(Number);
    let total = hh * 60 + mm;
    const out: string[] = [];
    for (const id of Array.from(sel)) {
      out.push(Math.floor(total / 60) % 24 + ':' + String(total % 60).padStart(2, '0'));
      total += durations[id] || 30;
    }
    return out;
  })();

  async function save() {
    setErr(''); setOkMsg('');
    try {
      if (!f.date) throw new Error('Укажите дату');
      if (!f.type_id) throw new Error('Выберите тип собрания');
      if (sel.size === 0) throw new Error('Выберите хотя бы один дом');
      const res: any = await api.post('/meetings/bulk', {
        ...f, employee_ids: [],
        items: Array.from(sel).map((id) => ({ house_id: id, duration: durations[id] || 30 })) });
      setOkMsg('Создано собраний: ' + res.created);
      props.onSaved();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <Modal open={props.open} title="Массовое добавление собраний" onClose={props.onClose} wide>
      <div>
        <ErrorBanner message={err} />
        {okMsg && <div className="mb-3 rounded-lg bg-emerald-50 text-emerald-700 px-4 py-2 text-sm">{okMsg}</div>}
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Тип собрания *">
            <select className="input" value={f.type_id}
              onChange={(e) => {
                const t = types.find((x: any) => String(x.id) === e.target.value);
                setF({ ...f, type_id: e.target.value,
                  cost: (t && t.default_price) ? String(t.default_price) : f.cost });
              }}>
              <option value="">— выберите тип —</option>
              {types.map((t: any) => <option key={t.id} value={t.id}>{t.name}{t.default_price ? ' · ' + t.default_price + ' ₽' : ''}</option>)}
            </select>
          </Field>
          <Field label="Заказчик">
            <select className="input" value={f.company_id}
              onChange={(e) => setF({ ...f, company_id: e.target.value })}>
              <option value="">— УК дома —</option>
              {companies.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Дата *"><input type="date" className="input" value={f.date}
            onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Время первого собрания *"><input type="time" step={1800} className="input"
            value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></Field>
          <Field label="Стоимость, ₽ (пусто — типовая)"><input type="number" className="input"
            value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></Field>
          <Field label="Ответственный">
            <select className="input" value={f.responsible_id}
              onChange={(e) => setF({ ...f, responsible_id: e.target.value })}>
              <option value="">—</option>
              {employees.map((e: any) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-3 text-xs text-slate-500">
          Времена назначатся автоматически (длительность можно задать для каждого дома): {sel.size ? times.join(', ') + (sel.size > times.length ? '…' : '') : 'выберите дома, чтобы увидеть расписание'}
        </div>
        <div className="mt-4">
          <div className="flex items-center justify-between mb-2">
            <label className="label !mb-0">Дома ({sel.size} из {houses.length} выбрано)</label>
            <button type="button" className="text-xs text-blue-600 hover:underline" onClick={toggleAll}>
              {sel.size === houses.length && houses.length > 0 ? 'Снять все' : 'Выбрать все'}
            </button>
          </div>
          <div className="border border-slate-200 rounded-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
            {houses.map((h: any) => (
              <div key={h.id} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 text-sm">
                <label className="flex items-center gap-3 cursor-pointer flex-1">
                  <input type="checkbox" checked={sel.has(h.id)} onChange={() => toggleHouse(h.id)} />
                  <span>{h.address_short || h.address}</span>
                </label>
                {sel.has(h.id) && (
                  <select className="input !w-28 !py-1 !text-xs"
                    value={durations[h.id] || 30}
                    onChange={(e) => setDurations({ ...durations, [h.id]: Number(e.target.value) })}>
                    <option value={30}>30 минут</option>
                    <option value={60}>1 час</option>
                    <option value={90}>1,5 часа</option>
                    <option value={120}>2 часа</option>
                  </select>
                )}
              </div>
            ))}
            {houses.length === 0 && <div className="p-3 text-sm text-slate-400">Сначала добавьте дома</div>}
          </div>
        </div>
        <div className="mt-4"><Field label="Комментарий (для всех собраний)">
          <textarea className="input" rows={2} value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} /></Field></div>
        <div className="mt-6 flex justify-end gap-2"><button className="btn" onClick={save}>Создать собрания</button></div>
      </div>
    </Modal>
  );
}

export default function Meetings() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [types, setTypes] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [sel, setSel] = useState<Set<number>>(new Set());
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

  function toggleSel(id: number) {
    const s = new Set(sel);
    if (s.has(id)) s.delete(id); else s.add(id);
    setSel(s);
  }
  function toggleAllSel() {
    if (data && sel.size === data.items.length) setSel(new Set());
    else if (data) setSel(new Set(data.items.map((x: any) => x.id)));
  }
  async function deleteSelected() {
    if (!sel.size) return;
    if (!confirmDialog('Удалить выбранные собрания (' + sel.size + ')?\n' +
        'Будут удалены и их платежи, задачи, комментарии. Отменить нельзя.')) return;
    setErr('');
    try {
      const r: any = await api.post('/meetings/bulk-delete', { ids: Array.from(sel) });
      setSel(new Set());
      setErr('');
      load();
      alert('Удалено собраний: ' + r.deleted);
    } catch (e: any) { setErr(e.message); }
  }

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
        <div className="flex gap-2">
          {sel.size > 0 && (
            <button className="btn-danger" onClick={deleteSelected}>🗑 Удалить выбранные ({sel.size})</button>
          )}
          {sel.size > 0 && (
            <button className="btn-secondary" onClick={() =>
              window.open('/api/reports/meetings?ids=' + Array.from(sel).join(','), '_blank')
            }>📄 Отчёт по выбранным ({sel.size})</button>
          )}
          <button className="btn-secondary" onClick={() => setBulk(true)}>⚡ Массовое добавление</button>
          <button className="btn" onClick={() => setOpen(true)}>+ Добавить собрание</button>
        </div>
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
        <table className="w-full min-w-[960px]">
          <thead><tr>
            <th className="table-th !w-10">
              <input type="checkbox" checked={!!data && data.items.length > 0 && sel.size === data.items.length}
                onChange={toggleAllSel} title="Выбрать все на странице" />
            </th>
            <th className="table-th">Дата</th><th className="table-th">Дом</th><th className="table-th">Тип</th>
            <th className="table-th">Стоимость</th><th className="table-th">Долг</th>
            <th className="table-th">ГЖИ</th><th className="table-th">Ответственный</th>
            <th className="table-th">Статус</th><th className="table-th">Результат</th>
          </tr></thead>
          <tbody>
            {data && data.items.map((m: any) => (
              <tr key={m.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => nav('/meetings/' + m.id)}>
                <td className="table-td" onClick={(e) => { e.stopPropagation(); toggleSel(m.id); }}>
                  <input type="checkbox" checked={sel.has(m.id)} onChange={() => toggleSel(m.id)} />
                </td>
                <td className="table-td">{fmtDate(m.date)}{m.time ? <span className="text-slate-400"> {m.time}</span> : null}</td>
                <td className="table-td font-medium">{m.house_address}</td>
                <td className="table-td">{m.type_name || '—'}</td>
                <td className="table-td">{fmtMoney(m.cost)}</td>
                <td className={'table-td ' + (m.debt > 0 ? 'text-rose-600' : 'text-slate-400')}>{fmtMoney(m.debt)}</td>
                <td className="table-td">
                  {fmtDate(m.gzhi_date) || '—'}
                  {m.gzhi_status && <div className="mt-1"><Badge kind="gzhi" value={m.gzhi_status} /></div>}
                </td>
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
            {page < Math.ceil(data.total / data.per_page) && <button className="btn-secondary" onClick={() => setParams({ q, status, page: String(page + 1) })}>→</button>}
          </div>
        )}
      </Card>

      <Modal open={open} title="Добавить собрание" onClose={() => setOpen(false)} wide>
        <MeetingForm initial={null} onSaved={() => { setOpen(false); load(); }} />
      </Modal>

      <BulkMeetingModal open={bulk} onClose={() => setBulk(false)} onSaved={load} />
    </div>
  );
}
