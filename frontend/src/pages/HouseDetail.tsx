import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api, fmtMoney, fmtDate, fmtDateTime } from '../api';
import { Card, Badge, Empty, ErrorBanner, Modal, Field, confirmDialog } from '../ui';
import { HouseForm } from './Houses';

function HousePicker(props: { value: number | null; onChange: (v: string) => void }) {
  const [houses, setHouses] = useState<any[]>([]);
  useEffect(() => { api.get('/houses?per_page=1000').then((d: any) => setHouses(d.items)).catch(() => {}); }, []);
  return (
    <select className="input !py-1 !text-xs" value={props.value || ''} onChange={(e) => props.onChange(e.target.value)}>
      <option value="">— без дома —</option>
      {houses.map((h: any) => <option key={h.id} value={h.id}>{h.address_short || h.address}</option>)}
    </select>
  );
}

const REG_FIELDS: any = {
  address: 'Адрес (для поиска дома)',
  apartment: 'Номер квартиры *',
  area: 'Площадь квартиры',
  ownership_type: 'Вид собственности',
  owner_number: 'Реестровый номер',
};

export function RegistryImportModal(props: { houseId?: string; open: boolean; onClose: () => void; onImported: (res: any) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mapping, setMapping] = useState<any>({});
  const [sample, setSample] = useState<any[]>([]);
  const [stage, setStage] = useState<'file' | 'map' | 'preview'>('file');
  const [multi, setMulti] = useState(false);
  const [fixedOn, setFixedOn] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  function reset() {
    setFile(null); setPreview(null); setRows([]); setSelected(new Set());
    setMapping({}); setSample([]); setErr(''); setStage('file');
  }

  function afterPreview(res: any, goStage: 'map' | 'preview') {
    setPreview(res);
    setRows(res.rows || []);
    setSelected(new Set((res.rows || [])
      .map((r: any, i: number) => (r.house_id && r.apartment ? i : -1))
      .filter((i: number) => i >= 0)));
    if (res.columns && Object.keys(res.columns).length) {
      setMapping((prev: any) => Object.keys(prev).length ? prev : {
        header_row: res.header_row,
        address: res.columns.address ?? null,
        apartment: res.columns.apartment ?? null,
        area: res.columns.area ?? null,
        ownership_type: res.columns.ownership_type ?? null,
        owner_number: res.columns.owner_number ?? null,
      });
    }
    if (res.needs_mapping) {
      setSample(res.sample || []);
      setMapping({ header_row: 0, address: null, apartment: null, area: null,
        ownership_type: null, owner_number: null });
      setStage('map');
      return;
    }
    setStage(goStage);
  }

  async function loadPreview(mappingOverride?: any) {
    setErr('');
    if (!file) { setErr('Выберите файл .xlsx'); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (props.houseId) {
        fd.append('house_id', props.houseId);
        fd.append('fixed', fixedOn ? '1' : '0');
      }
      const m = mappingOverride !== undefined ? mappingOverride : mapping;
      if (m && (m.apartment !== null && m.apartment !== undefined) && Object.keys(m).length) {
        fd.append('mapping', JSON.stringify(m));
      }
      if (multi) fd.append('multi', '1');
      const res = await api.upload('/houses/registry/import/preview', fd);
      // с явным сопоставлением идём сразу к предпросмотру,
      // автопроверка всегда открывает шаг выбора столбцов
      afterPreview(res, mappingOverride !== undefined ? 'preview' : 'map');
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }

  function setCol(field: string, value: string) {
    setMapping({ ...mapping, [field]: value === '' ? null : Number(value) });
  }

  function toggleRow(i: number) {
    const s = new Set(selected);
    if (s.has(i)) s.delete(i); else s.add(i);
    setSelected(s);
  }
  function toggleAll() {
    if (selected.size === rows.length) setSelected(new Set());
    else setSelected(new Set(rows.map((_, i) => i)));
  }

  function setRowHouse(i: number, houseId: string) {
    setRows(rows.map((r, j) => j === i ? { ...r, house_id: houseId ? Number(houseId) : null } : r));
  }

  function assignGroup(addr: string, houseId: string) {
    setRows(rows.map((r) => r.excel_address === addr
      ? { ...r, house_id: houseId ? Number(houseId) : null,
          status: houseId ? 'matched' : 'unmatched', score: houseId ? 1 : r.score }
      : r));
  }

  async function apply() {
    setErr('');
    const toImport = rows.filter((r, i) => selected.has(i) && r.house_id && r.apartment);
    if (!toImport.length) { setErr('Нет строк, привязанных к дому. Укажите дом для строк вручную.'); return; }
    setBusy(true);
    try {
      const res: any = await api.post('/houses/registry/import/apply', { rows: toImport });
      props.onImported(res);
      reset();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <Modal open={props.open} title="Импорт реестра из Excel" onClose={() => { reset(); props.onClose(); }} wide>
      <div>
        <ErrorBanner message={err} />
        {stage === 'file' || stage === 'map' ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              Загрузите Excel-файл (.xlsx). Программа попробует распознать столбцы сама,
              а если не получится — вы укажете их вручную. Названия улиц могут быть полными
              («улица Ленина, дом 10») — программа сама сопоставит их с домами.
            </p>
            <input type="file" accept=".xlsx,.xlsm" className="input"
              onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)} />
            <button className="btn" disabled={busy || !file} onClick={() => loadPreview()}>
              {busy ? 'Обработка…' : 'Проверить файл'}
            </button>
            {stage === 'map' && preview && (
              <div className="border-t border-slate-200 pt-4">
                <h4 className="font-semibold text-sm mb-2">
                  Шаг 2. Выберите столбцы из вашего файла
                  {preview.headers && preview.headers.length ? ' (распознаны автоматически — проверьте)' : ''}
                </h4>
                <div className="grid sm:grid-cols-2 gap-3">
                  {Object.keys(REG_FIELDS).map((field) => (
                    <div key={field}>
                      <label className="label">{REG_FIELDS[field]}</label>
                      <select className="input" value={mapping[field] === null || mapping[field] === undefined ? '' : mapping[field]}
                        onChange={(e) => setCol(field, e.target.value)}>
                        <option value="">— не выбран —</option>
                        {(preview.headers && preview.headers.length
                          ? preview.headers.map((h: string, i: number) => ({ h, i }))
                          : Array.from({ length: preview.max_col || 0 }, (_, i) => ({ h: 'Столбец ' + (i + 1), i }))
                        ).map((c: any) => (
                          <option key={c.i} value={c.i}>{c.h || 'Столбец ' + (c.i + 1)}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                <label className="flex items-center gap-2 mt-3 text-sm">
                  <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />
                  В файле реестры нескольких домов идут подряд (адрес дома, затем его квартиры, потом следующий дом)
                </label>
                {props.houseId && (
                  <label className="flex items-center gap-2 mt-2 text-sm">
                    <input type="checkbox" checked={fixedOn} onChange={(e) => setFixedOn(e.target.checked)} />
                    Привязать ВСЕ строки к этому дому. Включайте ТОЛЬКО если в файле реестр одного дома. Иначе дома ищутся по адресам из файла автоматически
                  </label>
                )}
                <label className="label mt-3">Строка заголовков (номер строки в Excel, начиная с 1)</label>
                <input type="number" min={1} className="input !w-40" value={(mapping.header_row ?? 0) + 1}
                  onChange={(e) => setMapping({ ...mapping, header_row: Math.max(0, (parseInt(e.target.value) || 1) - 1) })} />
                {sample.length > 0 && (
                  <div className="mt-3 border border-slate-200 rounded-lg overflow-x-auto max-h-40">
                    <table className="w-full text-xs">
                      <tbody>
                        {sample.map((row: any, ri: number) => (
                          <tr key={ri} className={(mapping.header_row === ri) ? 'bg-blue-50 font-medium' : 'hover:bg-slate-50'}>
                            <td className="px-2 py-1 text-slate-400 border-r border-slate-100">{ri + 1}</td>
                            {row.map((cell: string, ci: number) => (
                              <td key={ci} className="px-2 py-1 border-r border-slate-50 whitespace-nowrap">{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <button className="btn mt-3" disabled={busy || mapping.apartment === null || mapping.apartment === undefined}
                  onClick={() => loadPreview(mapping)}>
                  {busy ? 'Обработка…' : 'Продолжить с выбранными столбцами'}
                </button>
              </div>
            )}
          </div>
        ) : stage === 'preview' && preview && (
          <div className="space-y-3">
            <div className="text-sm">
              Найдено строк: <b>{preview.total}</b> · сопоставлено с домами: <b className="text-emerald-600">{preview.matched}</b> ·
              не сопоставлено: <b className="text-rose-600">{preview.unmatched}</b>.
              {(() => {
                const nHouses = new Set(rows.filter((r: any) => r.house_id).map((r: any) => r.house_id)).size;
                return <div className="mt-1 text-xs text-slate-500">Домов в файле: {nHouses}</div>;
              })()}
              {preview.fixed_overridden && (
                <div className="mt-1 text-xs text-amber-600">
                  В файле несколько адресов, поэтому привязка к одному дому отключена — дома найдены по адресам из файла.
                </div>
              )}
              Проверьте дом у несопоставленных строк (можно выбрать вручную).
            </div>
            {preview.multi && preview.blocks && (
              <div className="border border-slate-200 rounded-lg p-3">
                <h4 className="font-semibold text-sm mb-2">Дома в файле ({preview.blocks.length})</h4>
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {preview.blocks.map((b: any, i: number) => (
                    <div key={i} className="flex items-center justify-between gap-3 py-1">
                      <span className="truncate">{b.excel_address}</span>
                      <span className="shrink-0">
                        {b.status === 'matched'
                          ? <span className="text-emerald-600">{b.house_address} · {b.rows} кв.</span>
                          : <span className="text-rose-500">дом не найден · {b.rows} кв.</span>}
                      </span>
                    </div>
                  ))}
                </div>
                {preview.blocks.some((b: any) => b.status === 'unmatched') && (
                  <p className="mt-2 text-xs text-amber-600">
                    У домов с пометкой «не найден» проверьте написание адреса в программе или добавьте дом,
                    затем повторите импорт.
                  </p>
                )}
              </div>
            )}
            {(() => {
              const unmatchedAddrs = Array.from(new Set(
                rows.filter((r: any) => r.status === 'unmatched' && r.excel_address).map((r: any) => r.excel_address)));
              if (!unmatchedAddrs.length) return null;
              return (
                <div className="border border-amber-300 bg-amber-50 rounded-lg p-3">
                  <h4 className="font-semibold text-sm mb-2">
                    Не найдены автоматически ({unmatchedAddrs.length}) — привяжите к дому вручную
                  </h4>
                  <div className="max-h-40 overflow-y-auto divide-y divide-amber-200 text-xs">
                    {unmatchedAddrs.map((addr: any) => (
                      <div key={addr} className="flex items-center justify-between gap-3 py-1.5">
                        <span className="truncate">{addr}</span>
                        <span className="shrink-0"><HousePicker value={null} onChange={(v: string) => assignGroup(addr, v)} /></span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
            <div className="border border-slate-200 rounded-lg max-h-80 overflow-y-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="sticky top-0 bg-white"><tr>
                  <th className="table-th !w-10">
                    <input type="checkbox" checked={selected.size === rows.length && rows.length > 0}
                      onChange={toggleAll} title="Выбрать все / снять все" />
                  </th>
                  <th className="table-th">Стр.</th><th className="table-th">Адрес из файла</th>
                  <th className="table-th">Кв.</th><th className="table-th">Площадь</th>
                  <th className="table-th">Дом</th><th className="table-th">Совпадение</th>
                </tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className={r.status === 'unmatched' ? 'bg-rose-50' : (selected.has(i) ? 'bg-blue-50/50' : '')}>
                      <td className="table-td">
                        <input type="checkbox" checked={selected.has(i)} onChange={() => toggleRow(i)} />
                      </td>
                      <td className="table-td text-slate-400">{r.row}</td>
                      <td className="table-td">{r.excel_address || '—'}</td>
                      <td className="table-td">{r.apartment}</td>
                      <td className="table-td">{r.area || '—'}</td>
                      <td className="table-td">
                        <HousePicker value={r.house_id} onChange={(v) => setRowHouse(i, v)} />
                      </td>
                      <td className="table-td">
                        {r.status === 'matched'
                          ? <span className="text-emerald-600">{Math.round(r.score * 100)}%</span>
                          : <span className="text-rose-500">нет</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setStage('map')}>← Изменить столбцы</button>
              <button className="btn-secondary" onClick={() => { reset(); }}>Другой файл</button>
              <button className="btn" disabled={busy || selected.size === 0} onClick={apply}>
                {busy ? 'Импорт…' : 'Импортировать выбранные (' + selected.size + ')'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function HouseDetail() {
  const { id } = useParams();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const [registry, setRegistry] = useState<any[]>([]);
  const [newRow, setNewRow] = useState({ apartment: '', area: '', ownership_type: '', owner_number: '' });
  const [importOpen, setImportOpen] = useState(false);
  const [regSel, setRegSel] = useState<Set<number>>(new Set());
  const [okMsg, setOkMsg] = useState('');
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

  async function delRowsBulk(ids: number[]) {
    if (!ids.length) return;
    setErr('');
    try {
      await api.post('/houses/' + id + '/registry/bulk-delete', { ids });
      setRegSel(new Set());
      const d = await api.get('/houses/' + id + '/registry');
      setRegistry(d.items);
    } catch (e: any) { setErr(e.message); }
  }

  async function clearRegistry() {
    if (!confirmDialog('Удалить ВЕСЬ реестр квартир этого дома (' + registry.length + ' строк)? Отменить нельзя.')) return;
    setErr('');
    try {
      await api.del('/houses/' + id + '/registry');
      setRegSel(new Set());
      setRegistry([]);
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
          <h1 className="text-2xl font-semibold mt-1" title={h.address}>{h.address_short || h.address}</h1>
          <div className="mt-1 flex gap-2 items-center">
            <Badge kind="house" value={h.status} />
            {h.management_type && <span className="text-sm text-slate-500">Способ управления: {h.management_type}</span>}
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setEdit(true)}>✏️ Редактировать</button>
          <button className="btn-secondary" onClick={archive}>🗄 В архив</button>
          <button className="btn-danger" onClick={remove}>🗑 Удалить</button>
        </div>
      </div>

      <ErrorBanner message={err} />
      {okMsg && <div className="rounded-lg bg-emerald-50 text-emerald-700 px-4 py-2 text-sm">{okMsg}</div>}

      <div className="grid lg:grid-cols-3 gap-4">
        <Card>
          <h3 className="font-semibold mb-3">Основная информация</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-400">Способ управления</dt><dd>{h.management_type || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Площадь</dt><dd>{h.area ? h.area + ' м²' : '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Квартир</dt><dd>{h.apartments || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Этажей</dt><dd>{h.floors || '—'}</dd></div>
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

      <Card className="!p-0 overflow-x-auto">
        <div className="px-5 pt-5 flex items-center justify-between">
          <h3 className="font-semibold">Реестр квартир ({registry.length})</h3>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">Общая площадь по реестру: {totalArea ? totalArea + ' м²' : '—'}</span>
            {regSel.size > 0 && (
              <button className="btn-danger !py-1.5 !text-xs"
                onClick={() => { if (confirmDialog('Удалить выбранные строки (' + regSel.size + ')?')) delRowsBulk(Array.from(regSel)); }}>
                🗑 Удалить выбранные ({regSel.size})
              </button>
            )}
            {registry.length > 0 && (
              <button className="btn-danger !py-1.5 !text-xs" onClick={clearRegistry}>
                🗑 Удалить весь реестр
              </button>
            )}
            <button className="btn-secondary !py-1.5 !text-xs" onClick={() => { setOkMsg(''); setImportOpen(true); }}>
              ⬆ Импорт из Excel
            </button>
          </div>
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
            <th className="table-th !w-10">
              <input type="checkbox" checked={registry.length > 0 && regSel.size === registry.length}
                onChange={() => setRegSel(regSel.size === registry.length ? new Set() : new Set(registry.map((r: any) => r.id)))}
                title="Выбрать все / снять все" />
            </th>
            <th className="table-th">Квартира</th><th className="table-th">Площадь, м²</th>
            <th className="table-th">Вид собственности</th><th className="table-th">Номер собственности</th>
            <th className="table-th"></th>
          </tr></thead>
          <tbody>
            {registry.map((r: any) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="table-td">
                  <input type="checkbox" checked={regSel.has(r.id)}
                    onChange={() => {
                      const s = new Set(regSel);
                      if (s.has(r.id)) s.delete(r.id); else s.add(r.id);
                      setRegSel(s);
                    }} />
                </td>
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
        {registry.length === 0 && <Empty text="Реестр пуст. Добавьте квартиры вручную или импортируйте из Excel." />}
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

      <RegistryImportModal houseId={id!} open={importOpen} onClose={() => setImportOpen(false)}
        onImported={(res: any) => {
          setImportOpen(false);
          setOkMsg('Импорт завершён: добавлено ' + res.added +
            (res.skipped ? ', пропущено ' + res.skipped : '') +
            (res.no_house ? ', без дома ' + res.no_house : ''));
          load();
        }} />
    </div>
  );
}
