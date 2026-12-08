import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { api, fmtMoney } from '../api';
import { Card, Modal, Badge, Field, ErrorBanner, Empty, confirmDialog } from '../ui';
import { RegistryImportModal } from './HouseDetail';

const MANAGEMENT_TYPES = ['УК', 'ТСЖ', 'ЖСК', 'Непосредственное управление'];

const EMPTY = { address: '', management_type: '', area: '', apartments: '',
  floors: '', phone: '', comment: '', status: 'potential' };

export function HouseForm(props: { initial?: any; onSaved: () => void }) {
  const [f, setF] = useState(props.initial
    ? { ...EMPTY, ...props.initial, company_name: props.initial.company_name || '' }
    : EMPTY);
  const [err, setErr] = useState('');
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function save() {
    setErr('');
    try {
      if (props.initial && props.initial.id) await api.put('/houses/' + props.initial.id, f);
      else await api.post('/houses', f);
      props.onSaved();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <div>
      <ErrorBanner message={err} />
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Адрес *"><input className="input" value={f.address} onChange={set('address')} /></Field>
        <Field label="Способ управления">
          <select className="input" value={f.management_type || ''} onChange={set('management_type')}>
            <option value="">— не указан —</option>
            {MANAGEMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Общая площадь, м²"><input type="number" className="input" value={f.area || ''} onChange={set('area')} /></Field>
        <Field label="Квартир"><input type="number" className="input" value={f.apartments || ''} onChange={set('apartments')} /></Field>
        <Field label="Этажей"><input type="number" className="input" value={f.floors || ''} onChange={set('floors')} /></Field>
        <Field label="Телефон"><input className="input" value={f.phone || ''} onChange={set('phone')} /></Field>
        <Field label="Статус">
          <select className="input" value={f.status} onChange={set('status')}>
            <option value="potential">Потенциальный</option>
            <option value="active">В работе</option>
            <option value="done">Успешно</option>
            <option value="failed">Неуспешно</option>
            <option value="archived">Архивный</option>
          </select>
        </Field>
        <Field label="Комментарий"><input className="input" value={f.comment || ''} onChange={set('comment')} /></Field>
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <button className="btn" onClick={save}>Сохранить</button>
      </div>
    </div>
  );
}

export default function Houses() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [regImport, setRegImport] = useState(false);
  const [err, setErr] = useState('');
  const nav = useNavigate();
  const q = params.get('q') || '';
  const status = params.get('status') || '';
  const registry = params.get('registry') || '';
  const page = parseInt(params.get('page') || '1');

  const load = useCallback(() => {
    setErr('');
    api.get('/houses?q=' + encodeURIComponent(q) + '&status=' + status + '&registry=' + registry + '&page=' + page)
      .then(setData).catch((e) => setErr(e.message));
  }, [q, status, registry, page]);

  useEffect(load, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Дома</h1>
          <p className="text-sm text-slate-400">База многоквартирных домов</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setRegImport(true)}>⬆ Импорт реестра из Excel</button>
          <button className="btn-secondary" onClick={() => nav('/import')}>⬆ Импорт домов</button>
          <button className="btn" onClick={() => setOpen(true)}>+ Добавить дом</button>
        </div>
      </div>

      <ErrorBanner message={err} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="!p-4"><div className="text-2xl font-semibold">{data ? data.total : '…'}</div>
          <div className="text-xs text-slate-400">Всего домов</div></Card>
        <Card className="!p-4"><div className="text-2xl font-semibold text-emerald-600">{data ? data.with_registry : '…'}</div>
          <div className="text-xs text-slate-400">С реестром квартир</div></Card>
        <Card className="!p-4"><div className="text-2xl font-semibold text-rose-500">{data ? data.without_registry : '…'}</div>
          <div className="text-xs text-slate-400">Без реестра</div></Card>
      </div>

      <Card className="!p-0 overflow-x-auto">
        <div className="flex flex-wrap gap-2 p-4">
          <input className="input !w-64" placeholder="Поиск по адресу…" defaultValue={q}
            onKeyDown={(e: any) => { if (e.key === 'Enter') setParams({ q: e.target.value, status, registry }); }} />
          <select className="input !w-52" value={registry}
            onChange={(e) => setParams({ q, status, registry: e.target.value })}>
            <option value="">Реестр: все дома</option>
            <option value="yes">✓ Есть реестр</option>
            <option value="no">✗ Нет реестра</option>
          </select>
          <select className="input !w-44" value={status}
            onChange={(e) => setParams({ q, status: e.target.value, registry })}>
            <option value="">Все статусы</option>
            <option value="potential">Потенциальный</option>
            <option value="active">В работе</option>
            <option value="done">Проведено собрание</option>
            <option value="archived">Архивный</option>
          </select>
        </div>
        <table className="w-full min-w-[820px]">
          <thead><tr>
            <th className="table-th">Адрес</th><th className="table-th">Реестр</th><th className="table-th">Способ управления</th>
            <th className="table-th">Площадь</th><th className="table-th">Квартиры</th>
            <th className="table-th">Собраний</th><th className="table-th">Статус</th>
          </tr></thead>
          <tbody>
            {data && data.items.map((h: any) => (
              <tr key={h.id} className="hover:bg-slate-50 cursor-pointer"
                  onClick={() => nav('/houses/' + h.id)}>
                <td className="table-td font-medium text-blue-600" title={h.address}>{h.address_short || h.address}</td>
                <td className="table-td">
                  {h.has_registry
                    ? <span className="text-emerald-600 font-medium" title="Реестр квартир заполнен">✓ {h.registry_count} кв.</span>
                    : <span className="text-rose-500 font-medium" title="Реестра нет">✗ нет</span>}
                </td>
                <td className="table-td">{h.management_type || '—'}</td>
                <td className="table-td">{h.area ? h.area + ' м²' : '—'}</td>
                <td className="table-td">{h.apartments || '—'}</td>
                <td className="table-td">{h.meetings_count}</td>
                <td className="table-td"><Badge kind="house" value={h.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 && <Empty text="Дома не найдены. Добавьте первый дом или импортируйте реестр из Excel." />}
        {data && data.total > data.per_page && (
          <div className="flex items-center gap-2 p-4 text-sm">
            <span className="text-slate-400">Страница {page} из {Math.ceil(data.total / data.per_page)}</span>
            {page > 1 && <button className="btn-secondary" onClick={() => setParams({ q, status, page: String(page - 1) })}>←</button>}
            {page < Math.ceil(data.total / data.per_page) && <button className="btn-secondary" onClick={() => setParams({ q, status, page: String(page + 1) })}>→</button>}
          </div>
        )}
      </Card>

      <Modal open={open} title="Добавить дом" onClose={() => setOpen(false)} wide>
        <HouseForm initial={EMPTY} onSaved={() => { setOpen(false); load(); }} />
      </Modal>

      <RegistryImportModal houseId="" open={regImport} onClose={() => setRegImport(false)}
        onImported={() => { setRegImport(false); load(); }} />
    </div>
  );
}
