import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtMoney, fmtDate } from '../api';
import { Card, Badge, Empty, ErrorBanner, Modal, Field, confirmDialog } from '../ui';

const MONTHS = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

const kindColors: any = {
  meeting: 'bg-rose-100 border-rose-300 text-rose-700',
  gzhi: 'bg-blue-100 border-blue-300 text-blue-700',
  call: 'bg-emerald-100 border-emerald-300 text-emerald-700',
  custom: 'bg-amber-100 border-amber-300 text-amber-700',
};

function EventModal(props: { date: string; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  async function save() {
    setErr('');
    try {
      await api.post('/dashboard/events', { date: props.date, title, note });
      setTitle(''); setNote('');
      props.onSaved();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <Modal open={props.open} title={'Событие на ' + fmtDate(props.date)} onClose={props.onClose}>
      <div>
        <ErrorBanner message={err} />
        <Field label="Название события *"><input className="input" value={title}
          onChange={(e) => setTitle(e.target.value)} placeholder="Например: встреча, звонок, напоминание" /></Field>
        <div className="mt-3"><Field label="Заметка"><textarea className="input" rows={2} value={note}
          onChange={(e) => setNote(e.target.value)} /></Field></div>
        <div className="mt-5 flex justify-end"><button className="btn" onClick={save}>Добавить</button></div>
      </div>
    </Modal>
  );
}

function DayModal(props: { date: string; open: boolean; events: any; onClose: () => void; onAdd: () => void }) {
  const all: { label: string; kind: string; ref: any }[] = [];
  const ev = props.events || {};
  for (const k of ['meeting', 'gzhi', 'call', 'custom']) {
    for (const e of (ev[k] || [])) all.push({ label: e.label, kind: k, ref: e.ref });
  }
  return (
    <Modal open={props.open} title={'События на ' + fmtDate(props.date)} onClose={props.onClose}>
      <div>
        {all.length ? (
          <ul className="space-y-2">
            {all.map((e, i) => (
              <li key={i} className="flex items-start gap-2 text-sm border-t border-slate-100 pt-2">
                <span className={'w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ' + ({
                  meeting: 'bg-rose-400', gzhi: 'bg-blue-400',
                  call: 'bg-emerald-400', custom: 'bg-amber-400' } as any)[e.kind]} />
                <div className="min-w-0">
                  {e.kind === 'custom'
                    ? <span className="text-slate-700">{e.label}</span>
                    : <Link to={'/meetings/' + e.ref} className="text-blue-600 hover:underline">{e.label}</Link>}
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty text="В этот день событий нет" />}
        <div className="mt-5 flex justify-end">
          <button className="btn" onClick={props.onAdd}>+ Добавить событие</button>
        </div>
      </div>
    </Modal>
  );
}

export default function Dashboard() {
  const today = new Date();
  const iso = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const [ym, setYm] = useState(today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0'));
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [addDate, setAddDate] = useState<string | null>(null);
  const [dayView, setDayView] = useState<string | null>(null);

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

  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(ym + '-' + String(d).padStart(2, '0'));

  const ev = (data && data.events) || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Главная</h1>
          <p className="text-sm text-slate-400">Календарь работы: собрания, сдача в ГЖИ, дни звонка</p>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn-secondary" onClick={() => shift(-1)}>←</button>
          <div className="font-medium w-36 text-center">{MONTHS[m - 1]} {y}</div>
          <button className="btn-secondary" onClick={() => shift(1)}>→</button>
          <button className="btn-secondary" onClick={() => setYm(today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0'))}>Сегодня</button>
        </div>
      </div>

      <ErrorBanner message={err} />

      <div className="grid lg:grid-cols-3 gap-4 items-start">
        {/* Календарь на весь месяц, компактные клетки */}
        <div className="lg:col-span-2">
          <div className="flex gap-3 text-xs text-slate-500 flex-wrap mb-2">
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-rose-300" /> Собрание</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-blue-300" /> Сдача в ГЖИ</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-300" /> Можно звонить</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-300" /> Своё событие</span>
            <span className="text-slate-400">· нажмите на день, чтобы посмотреть события</span>
          </div>
          <Card className="!p-0">
            <div className="grid grid-cols-7 border-b border-slate-100">
              {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((d) => (
                <div key={d} className="py-1.5 text-[11px] font-semibold text-slate-400 text-center">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {cells.map((cellIso, i) => {
                const dayEvents = cellIso ? ev[cellIso] : null;
                const isToday = cellIso === iso(today);
                const count = dayEvents
                  ? (dayEvents.meeting?.length || 0) + (dayEvents.gzhi?.length || 0) +
                    (dayEvents.call?.length || 0) + (dayEvents.custom?.length || 0)
                  : 0;
                return (
                  <button key={i}
                    onClick={() => cellIso && setDayView(cellIso)}
                    className={'relative min-h-[56px] border-b border-r border-slate-100 p-1 text-left align-top ' +
                      (cellIso ? 'hover:bg-blue-50 cursor-pointer' : 'bg-slate-50/50')}>
                    {cellIso && (
                      <div className={'text-[11px] ' + (isToday
                        ? 'font-bold text-white bg-blue-600 rounded-full w-5 h-5 flex items-center justify-center'
                        : 'text-slate-400')}>{Number(cellIso.slice(8))}</div>
                    )}
                    {dayEvents && (
                      <div className="mt-1 flex flex-wrap gap-0.5">
                        {['meeting', 'gzhi', 'call', 'custom'].map((k) =>
                          (dayEvents[k] || []).map((e: any, j: number) => (
                            <span key={k + j}
                              className={'w-2 h-2 rounded-full ' + ({
                                meeting: 'bg-rose-400', gzhi: 'bg-blue-400',
                                call: 'bg-emerald-400', custom: 'bg-amber-400' } as any)[k]}
                              title={e.label} />
                          ))
                        )}
                      </div>
                    )}
                    {count > 0 && (
                      <span className="absolute bottom-1 right-1 text-[9px] text-slate-400">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Список событий месяца */}
        <Card>
          <h3 className="font-semibold mb-3 text-sm">События на неделю вперёд</h3>
          {(() => {
            const all: { date: string; label: string; kind: string; ref: any }[] = [];
            const nowIso = iso(today);
            const weekLater = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);
            const weekIso = iso(weekLater);
            for (const day of Object.keys(ev)) {
              if (day < nowIso || day > weekIso) continue; // только будущие на неделю вперёд
              for (const k of ['meeting', 'gzhi', 'call', 'custom']) {
                for (const e of ev[day][k] || []) {
                  all.push({ date: day, label: e.label, kind: k, ref: e.ref });
                }
              }
            }
            all.sort((a, b) => a.date.localeCompare(b.date));
            if (!all.length) return <Empty text="Событий на ближайшую неделю нет" />;
            return (
              <ul className="space-y-1.5 max-h-[420px] overflow-y-auto">
                {all.map((e, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs border-t border-slate-100 pt-1.5">
                    <span className={'w-2 h-2 rounded-full mt-1 shrink-0 ' + ({
                      meeting: 'bg-rose-400', gzhi: 'bg-blue-400',
                      call: 'bg-emerald-400', custom: 'bg-amber-400' } as any)[e.kind]} />
                    <div className="min-w-0">
                      <span className="text-slate-400 mr-1">{String(Number(e.date.slice(8)))}.{e.date.slice(5, 7)}</span>
                      {e.kind === 'custom'
                        ? <span className="text-slate-700">{e.label}</span>
                        : <Link to={'/meetings/' + e.ref} className="text-blue-600 hover:underline">{e.label}</Link>}
                    </div>
                  </li>
                ))}
              </ul>
            );
          })()}
        </Card>
      </div>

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

      {dayView && (
        <DayModal date={dayView} open={!!dayView} events={ev[dayView]}
          onClose={() => setDayView(null)}
          onAdd={() => { setAddDate(dayView); setDayView(null); }} />
      )}
      {addDate && (
        <EventModal date={addDate} open={!!addDate}
          onClose={() => setAddDate(null)}
          onSaved={() => { setAddDate(null); load(); }} />
      )}
    </div>
  );
}
