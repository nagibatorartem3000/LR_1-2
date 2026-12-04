import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Card, ErrorBanner, OkBanner, Empty } from '../ui';

const FIELD_NAMES: any = {
  external_id: 'ID (внешний)', address: 'Адрес *', company_name: 'УК', area: 'Площадь',
  apartments: 'Квартир', entrances: 'Подъездов', floors: 'Этажей',
  contact_person: 'Контактное лицо', phone: 'Телефон', comment: 'Комментарий'
};

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<any[]>([]);
  const [sheet, setSheet] = useState('');
  const [mapping, setMapping] = useState<any>({});
  const [header, setHeader] = useState<string[]>([]);
  const [mode, setMode] = useState('add');
  const [step, setStep] = useState(1);
  const [report, setReport] = useState<any>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    setFile(f || null);
    setSheets([]); setSheet(''); setMapping({}); setReport(null); setErr(''); setOk(''); setStep(1);
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    api.upload('/import/preview', fd).then((d: any) => {
      setSheets(d.sheets);
      if (d.sheets.length === 1) chooseSheet(d.sheets[0].name);
      else setStep(2);
    }).catch((er) => setErr(er.message));
  }

  function chooseSheet(name: string) {
    setSheet(name);
    setErr('');
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('sheet', name);
    api.upload('/import/map', fd).then((d: any) => {
      setMapping(d.mapping);
      setHeader(d.header);
      setStep(3);
      if (d.missing_required.length) {
        setErr('Не найдены обязательные столбцы: ' + d.missing_required.join(', ') + '. Укажите их вручную.');
      }
    }).catch((er) => setErr(er.message));
  }

  function dryRun() {
    runImport(true);
  }

  function runImport(dry: boolean) {
    if (!file) return;
    setBusy(true); setErr(''); setOk('');
    const fd = new FormData();
    fd.append('file', file);
    fd.append('sheet', sheet);
    fd.append('mapping', JSON.stringify(mapping));
    fd.append('mode', mode);
    fd.append('dry_run', String(dry));
    api.upload('/import/run', fd).then((r: any) => {
      setReport(r);
      setStep(4);
      setBusy(false);
      if (!dry) setOk('Импорт выполнен: добавлено ' + r.created + ', обновлено ' + r.updated + ', пропущено ' + r.skipped);
    }).catch((er) => { setErr(er.message); setBusy(false); });
  }

  return (
    <div className="space-y-4">
      <div>
        <Link to="/houses" className="text-sm text-blue-600 hover:underline">← Все дома</Link>
        <h1 className="text-2xl font-semibold mt-1">Импорт домов из Excel</h1>
        <p className="text-sm text-slate-400">Универсальный импорт реестра: выбор листа, сопоставление столбцов, проверка дубликатов</p>
      </div>

      <ErrorBanner message={err} />
      <OkBanner message={ok} />

      <Card>
        <h3 className="font-semibold mb-3">Шаг 1. Выберите файл .xlsx</h3>
        <input type="file" accept=".xlsx,.xlsm" onChange={pick} className="text-sm" />
        {sheets.length > 1 && step >= 2 && (
          <div className="mt-4">
            <h3 className="font-semibold mb-2">Шаг 2. Выберите лист</h3>
            <div className="flex flex-wrap gap-2">
              {sheets.map((sh: any) => (
                <button key={sh.name} className={sheet === sh.name ? 'btn' : 'btn-secondary'} onClick={() => chooseSheet(sh.name)}>
                  {sh.name} ({sh.max_row} строк)
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {step >= 3 && header.length > 0 && (
        <Card>
          <h3 className="font-semibold mb-3">Шаг 3. Сопоставление столбцов</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Object.keys(FIELD_NAMES).map((field) => (
              <div key={field}>
                <label className="label">{FIELD_NAMES[field]}</label>
                <select className="input" value={mapping[field] === undefined ? '' : mapping[field]}
                  onChange={(e) => setMapping({ ...mapping, [field]: e.target.value === '' ? undefined : Number(e.target.value) })}>
                  <option value="">— не сопоставлен —</option>
                  {header.map((h: string, i: number) => <option key={i} value={i}>{h || 'Столбец ' + (i + 1)}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="mt-4">
            <label className="label">Режим импорта</label>
            <select className="input !w-96" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="add">Добавить только новые дома</option>
              <option value="update">Обновить существующие и добавить новые</option>
              <option value="skip">Пропускать дубликаты, добавить новые</option>
            </select>
          </div>
          <div className="mt-4 flex gap-2">
            <button className="btn-secondary" disabled={busy} onClick={dryRun}>Проверить без записи</button>
            <button className="btn" disabled={busy} onClick={() => runImport(false)}>Выполнить импорт</button>
          </div>
        </Card>
      )}

      {step >= 4 && report && (
        <Card>
          <h3 className="font-semibold mb-3">{report.dry_run ? 'Проверка (без записи)' : 'Отчёт об импорте'}</h3>
          <div className="grid grid-cols-3 gap-4 mb-4">
            <div><div className="text-2xl font-semibold text-emerald-600">{report.created}</div><div className="text-xs text-slate-400">Новых домов</div></div>
            <div><div className="text-2xl font-semibold text-blue-600">{report.updated}</div><div className="text-xs text-slate-400">Обновлено</div></div>
            <div><div className="text-2xl font-semibold text-slate-500">{report.skipped}</div><div className="text-xs text-slate-400">Пропущено</div></div>
          </div>
          {report.errors_total > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm max-h-64 overflow-y-auto">
              <b>Ошибок: {report.errors_total}</b>
              <ul className="mt-2 space-y-1">
                {report.errors.map((e: any, i: number) => <li key={i}>Строка {e.row}: {e.error}</li>)}
              </ul>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
