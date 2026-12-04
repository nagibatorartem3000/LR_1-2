import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api, fmtMoney, fmtDate, fmtDateTime } from '../api';
import { Card, Badge, Empty, ErrorBanner, Modal, Field, confirmDialog } from '../ui';
import { HouseForm } from './Houses';

export default function HouseDetail() {
  const { id } = useParams();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const [registry, setRegistry] = useState<any[]>([]);
  const [newRow, setNewRow] = useState({ apartment: '', area: '', ownership_type: '', owner_number: '' });
  const nav = useNavigate();

  const load = useCallback(() => {
    api.get('/houses/' + id).then(setData).catch((e) => setErr(e.message));
    api.get('/houses/' + id + '/registry').then((d: any) => setRegistry(d.items)).catch(() => {});
  }, [id]);
  useEffect(load, [load]);

  if (err && !data) return <ErrorBanner message={err} />;
  if (!data) return <div className="text-slate-400 text-sm">Загрузка…</div>;
  const h = data.house;

  function archive() {
    if (!confirmDialog('Переместить дом в архив? История и финансы сохранятся.')) return;
    api.post('/houses/' + id + '/archive', {}).then(load).catch((e) => setErr(e.message));
  }
  function remove() {
    if (!confirmDialog('Удалить дом? Если у дома есть собрания или задачи, удаление будет заблокировано.')) return;
    api.del('/houses/' + id).then(() => nav('/houses')).catch((e) => setErr(e.message));
  }

  async function addRow() {
    if (!newRow.apartment.trim()) return;
    try {
      await api.post('/houses/' + id + '/registry', { rows: [newRow] });
      setNewRow({ apartment: '', area: '', ownership_type: '', owner_number: '' });
      const d = await api.get('/houses/' + id + '/registry');
      setRegistry(d.items);
    } catch (e: any) { setErr(e.message); }
  }

  async function delRow(rowId: number) {
    if (!confirmDialog('Удалить строку реестра?')) return;
    await api.del('/houses/registry/' + rowId);
    const d = await api.get('/houses/' + id + '/registry');
    setRegistry(d.items);
  }

  const totalArea = registry.reduce((s, r) => s + (Number(r.area) || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/houses" className="text-sm text-blue-600 hover:underline">← Все дома</Link>
          <h1 className="text-2xl font-semibold mt-1">{h.address}</h1>
          <div className="mt-1 flex gap-2 items-center">
            <Badge kind="house" value={h.status} />
            {h.company_name && <span className="text-sm text-slate-500">УК: {h.company_name} (заказчик)</span>}
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setEdit(true)}>✏️ Редактировать</button>
          <button className="btn-secondary" onClick={archive}>🗄 В архив</button>
          <button className="btn-danger" onClick={remove}>🗑 Удалить</button>
        </div>
      </div>

      <ErrorBanner message={err} />

      <div className="grid lg:grid-cols-3 gap-4">
        <Card>
          <h3 className="font-semibold mb-3">Основная информация</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-400">УК</dt><dd>{h.company_name || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Площадь</dt><dd>{h.area ? h.area + ' м²' : '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Квартир</dt><dd>{h.apartments || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Подъездов</dt><dd>{h.entrances || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Этажей</dt><dd>{h.floors || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Контакт</dt><dd>{h.contact_person || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Телефон</dt><dd>{h.phone || '—'}</dd></div>
          </dl>
          {h.comment && <p className="mt-3 text-sm text-slate-500">{h.comment}</p>}
        </Card>

        <Card>
          <h3 className="font-semibold mb-3">Финансы</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-400">Начислено</dt><dd className="font-medium">{fmtMoney(data.finance.accrued)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Получено</dt><dd className="font-medium text-emerald-600">{fmtMoney(data.finance.received)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Задолженность</dt><dd className="font-medium text-rose-600">{fmtMoney(data.finance.debt)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Сотрудников участвовало</dt><dd>{data.employees_count}</dd></div>
          </dl>
        </Card>

        <Card>
          <h3 className="font-semibold mb-3">Задачи по дому</h3>
          {data.tasks.length ? (
            <ul className="space-y-2 text-sm">
              {data.tasks.map((t: any) => (
                <li key={t.id} className="flex items-center justify-between gap-2">
                  <Link to={'/tasks'} className="text-blue-600 hover:underline truncate">{t.title}</Link>
                  <Badge kind="task" value={t.status} />
                </li>
              ))}
            </ul>
          ) : <Empty text="Задач пока нет" />}
        </Card>
      </div>

      {/* Реестр квартир */}
      <Card className="!p-0 overflow-x-auto">
        <div className="px-5 pt-5 flex items-center justify-between">
          <h3 className="font-semibold">Реестр квартир ({registry.length})</h3>
          <span className="text-xs text-slate-400">Общая площадь по реестру: {totalArea ? totalArea + ' м²' : '—'}</span>
        </div>
        <div className="flex flex-wrap gap-2 p-4">
          <input className="input !w-28" placeholder="Квартира" value={newRow.apartment}
            onChange={(e) => setNewRow({ ...newRow, apartment: e.target.value })} />
          <input className="input !w-28" placeholder="Площадь, м²" value={newRow.area}
            onChange={(e) => setNewRow({ ...newRow, area: e.target.value })} />
          <input className="input !w-44" placeholder="Вид собственности" value={newRow.ownership_type}
            onChange={(e) => setNewRow({ ...newRow, ownership_type: e.target.value })} />
          <input className="input !w-44" placeholder="Номер свидетельства" value={newRow.owner_number}
            onChange={(e) => setNewRow({ ...newRow, owner_number: e.target.value })} />
          <button className="btn" onClick={addRow}>+ Добавить</button>
        </div>
        <table className="w-full min-w-[640px]">
          <thead><tr>
            <th className="table-th">Квартира</th><th className="table-th">Площадь, м²</th>
            <th className="table-th">Вид собственности</th><th className="table-th">Номер собственности</th>
            <th className="table-th"></th>
          </tr></thead>
          <tbody>
            {registry.map((r: any) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="table-td font-medium">{r.apartment}</td>
                <td className="table-td">{r.area || '—'}</td>
                <td className="table-td">{r.ownership_type || '—'}</td>
                <td className="table-td">{r.owner_number || '—'}</td>
                <td className="table-td text-right">
                  <button className="text-rose-500 text-xs hover:underline" onClick={() => delRow(r.id)}>удалить</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {registry.length === 0 && <Empty text="Реестр пуст. Добавьте квартиры вручную (по одной или списком)." />}
      </Card>

      <Card className="!p-0 overflow-x-auto">
        <div className="px-5 pt-5"><h3 className="font-semibold">Собрания по дому</h3></div>
        <table className="w-full min-w-[560px] mt-3">
          <thead><tr><th className="table-th">Дата</th><th className="table-th">Название</th>
            <th className="table-th">Статус</th><th className="table-th">Результат</th><th className="table-th">Стоимость</th></tr></thead>
          <tbody>
            {data.meetings.map((m: any) => (
              <tr key={m.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => nav('/meetings/' + m.id)}>
                <td className="table-td">{fmtDate(m.date)}</td>
                <td className="table-td text-blue-600">{m.title || 'Собрание №' + m.id}</td>
                <td className="table-td"><Badge kind="meeting" value={m.status} /></td>
                <td className="table-td"><Badge kind="result" value={m.result} /></td>
                <td className="table-td">{fmtMoney(m.cost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.meetings.length === 0 && <Empty text="Собраний пока нет" />}
      </Card>

      <Card>
        <h3 className="font-semibold mb-3">История действий</h3>
        {data.logs.length ? (
          <ul className="space-y-2 text-sm">
            {data.logs.map((l: any) => (
              <li key={l.id}><span className="text-slate-700">{l.description}</span>
                <span className="block text-xs text-slate-400">{fmtDateTime(l.created)}{l.user ? ' · ' + l.user : ''}</span></li>
            ))}
          </ul>
        ) : <Empty text="История пуста" />}
      </Card>

      <Modal open={edit} title="Редактировать дом" onClose={() => setEdit(false)} wide>
        <HouseForm initial={h} onSaved={() => { setEdit(false); load(); }} />
      </Modal>
    </div>
  );
}
