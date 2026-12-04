import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtMoney, fmtDate } from '../api';
import { Card, Badge, Empty, ErrorBanner } from '../ui';

const MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

export default function Dashboard() {
  const today = new Date();
  const [ym, setYm] = useState(today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0'));
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');

  const load = useCallback(() => {
    setErr('');
    api.get('/dashboard/calendar?month=' + ym).then(setData).catch((e) => setErr(e.message));
  }, [ym]);
  useEffect(load, [load]);

  function shift(delta: number) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setYm(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
  }

  // сетка месяца
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const startOffset = (first.getDay() + 6) % 7; // неделя с понедельника
  const daysInMonth = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(ym + '-' + String(d).padStart(2, '0'));

  const ev = (data && data.events) || {};
  const kindColors: any = { meeting: 'bg-rose-100 border-rose-300 text-rose-700',
                            gzhi: 'bg-blue-100 border-blue-300 text-blue-700',
                            call: 'bg-emerald-100 border-emerald-300 text-emerald-700' };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Главная</h1>
          <p className="text-sm text-slate-400">Календарь работы: собрания, сдача в ГЖИ, дни звонка</p>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn-secondary" onClick={() => shift(-1)}>←</button>
          <div className="font-medium w-40 text-center">{MONTHS[m - 1]} {y}</div>
          <button className="btn-secondary" onClick={() => shift(1)}>→</button>
          <button className="btn-secondary" onClick={() => setYm(today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0'))}>Сегодня</button>
        </div>
      </div>

      <ErrorBanner message={err} />

      <div className="flex gap-4 text-xs text-slate-500 flex-wrap">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-rose-300" /> Собрание</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-blue-300" /> Сдача в ГЖИ</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-300" /> Можно звонить (10 рабочих дней после сдачи)</span>
      </div>

      <Card className="!p-0 overflow-x-auto">
        <div className="grid grid-cols-7 min-w-[760px] border-b border-slate-100">
          {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((d) => (
            <div key={d} className="px-3 py-2 text-xs font-semibold text-slate-400 text-center">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 min-w-[760px]">
          {cells.map((iso, i) => {
            const dayEvents = iso ? ev[iso] : null;
            const isToday = iso === (today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0'));
            return (
              <div key={i} className={'min-h-[92px] border-b border-r border-slate-100 p-1.5 ' + (iso ? '' : 'bg-slate-50/50')}>
                {iso && (
                  <div className={'text-xs mb-1 ' + (isToday ? 'font-bold text-blue-600' : 'text-slate-400')}>{Number(iso.slice(8))}</div>
                )}
                {dayEvents && ['meeting', 'gzhi', 'call'].map((k) =>
                  dayEvents[k].map((e: any, j: number) => (
                    <div key={k + j} className={'text-[10px] leading-tight rounded border px-1 py-0.5 mb-0.5 truncate ' + kindColors[k]}
                      title={e.label}>
                      {k === 'call' ? '📞 ' : ''}{e.label}
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <h3 className="font-semibold mb-3">Будущие собрания</h3>
          {data && data.upcoming.length ? (
            <ul className="space-y-2">
              {data.upcoming.map((mt: any) => (
                <li key={mt.id} className="flex items-center justify-between gap-2 text-sm border-t border-slate-100 pt-2">
                  <Link to={'/meetings/' + mt.id} className="text-blue-600 hover:underline truncate">
                    {fmtDate(mt.date)} · {mt.house}
                  </Link>
                  <Badge kind="meeting" value={mt.status} />
                </li>
              ))}
            </ul>
          ) : <Empty text="Запланированных собраний нет" />}
        </Card>
        <Card>
          <h3 className="font-semibold mb-3">Собрания в работе</h3>
          {data && data.in_work.length ? (
            <ul className="space-y-2">
              {data.in_work.map((mt: any) => (
                <li key={mt.id} className="flex items-center justify-between gap-2 text-sm border-t border-slate-100 pt-2">
                  <Link to={'/meetings/' + mt.id} className="text-blue-600 hover:underline truncate">
                    {fmtDate(mt.date)} · {mt.house}
                  </Link>
                  <span className="text-xs text-slate-400">{fmtMoney(mt.cost)}</span>
                </li>
              ))}
            </ul>
          ) : <Empty text="Собраний в работе нет" />}
        </Card>
      </div>
    </div>
  );
}
