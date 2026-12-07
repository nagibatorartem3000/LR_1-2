import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtMoney, fmtDateTime } from '../api';
import { Card, StatCard, ErrorBanner, Empty } from '../ui';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend,
  PieChart, Pie, Cell, LineChart, Line, AreaChart, Area, CartesianGrid
} from 'recharts';

const CHART_TOOLTIP = {
  contentStyle: { borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12, boxShadow: '0 4px 16px rgba(0,0,0,0.06)' },
};

const PERIODS = [
  { value: 'all', label: 'За всё время' },
  { value: 'year', label: 'Текущий год' },
  { value: 'month', label: 'Текущий месяц' }
];

export default function Analytics() {
  const [data, setData] = useState<any>(null);
  const [period, setPeriod] = useState('all');
  const [recentLimit, setRecentLimit] = useState(10);
  const [repFrom, setRepFrom] = useState('');
  const [repTo, setRepTo] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setErr('');
    api.get('/dashboard?period=' + period + '&limit=' + recentLimit).then(setData).catch((e) => setErr(e.message));
  }, [period, recentLimit]);

  if (err) return <ErrorBanner message={err} />;
  if (!data) return <div className="text-slate-400 text-sm">Загрузка…</div>;

  const s = data.stats;
  const m = data.charts.meetings_by_month.map((x: any) => ({
    name: x.month.slice(5) + '.' + x.month.slice(2, 4),
    Всего: x.total, Успешных: x.success, Заработок: x.received
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Аналитика</h1>
          <p className="text-sm text-slate-400">Статистика, финансы и графики</p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {PERIODS.map((p) => (
            <button key={p.value} onClick={() => setPeriod(p.value)}
              className={(period === p.value ? 'btn' : 'btn-secondary')}>
              {p.label}
            </button>
          ))}
          <input type="date" className="input !w-36 !py-1.5" value={repFrom} onChange={(e) => setRepFrom(e.target.value)} />
          <span className="text-slate-400 text-sm">—</span>
          <input type="date" className="input !w-36 !py-1.5" value={repTo} onChange={(e) => setRepTo(e.target.value)} />
          <button className="btn-secondary" onClick={() => {
            const sp = new URLSearchParams({ date_from: repFrom, date_to: repTo });
            window.open('/api/reports/period?' + sp.toString(), '_blank');
          }}>📄 Отчёт за период</button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
        <StatCard icon="📋" label="Всего собраний" value={String(s.meetings_total)} tone="blue" />
        <StatCard icon="✅" label="Успешных собраний" value={String(s.meetings_success)} tone="green" />
        <StatCard icon="❌" label="Неуспешных собраний" value={String(s.meetings_failure)} tone="red" />
        <StatCard icon="📈" label="Конверсия" value={s.conversion + '%'} tone="violet" />
        <StatCard icon="🏢" label="Всего домов" value={String(s.houses_total)} tone="teal" />
        <StatCard icon="⏳" label="Активных собраний" value={String(s.meetings_active)} tone="amber" />
        <StatCard icon="🗂" label="Незавершённых задач" value={String(s.tasks_open)} tone="red" />
        <StatCard icon="💵" label="Начислено" value={fmtMoney(s.accrued)} tone="blue" />
        <StatCard icon="💰" label="Получено" value={fmtMoney(s.received)} tone="green" />
        <StatCard icon="⭕" label="Задолженность" value={fmtMoney(s.debt)} tone="red" />
        <StatCard icon="📅" label="Заработок за месяц" value={fmtMoney(s.month_earnings)} tone="green" />
        <StatCard icon="🗓" label="Заработок за год" value={fmtMoney(s.year_earnings)} tone="blue" />
        <StatCard icon="🧾" label="Налоговая ставка" value={s.tax_rate + '%'} tone="teal" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <h3 className="font-semibold mb-4">Динамика собраний по месяцам</h3>
          {m.length ? (
            <ResponsiveContainer width="100%" height={230}>
              <defs>
                <linearGradient id="gBlue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#60a5fa" /><stop offset="100%" stopColor="#2563eb" />
                </linearGradient>
                <linearGradient id="gGreen" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34d399" /><stop offset="100%" stopColor="#059669" />
                </linearGradient>
              </defs>
              <BarChart data={m} barGap={2}>
                <CartesianGrid vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis fontSize={11} allowDecimals={false} tickLine={false} axisLine={false} width={30} />
                <Tooltip {...CHART_TOOLTIP} cursor={{ fill: 'rgba(59,130,246,0.06)' }} />
                <Legend iconType="circle" iconSize={8} />
                <Bar dataKey="Всего" fill="url(#gBlue)" radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="Успешных" fill="url(#gGreen)" radius={[6, 6, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty text="Нет данных за выбранный период" />}
        </Card>

        <Card>
          <h3 className="font-semibold mb-4">Динамика заработка по месяцам</h3>
          {m.length ? (
            <ResponsiveContainer width="100%" height={230}>
              <defs>
                <linearGradient id="gArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <AreaChart data={m}>
                <CartesianGrid vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis fontSize={11} tickLine={false} axisLine={false} width={54} />
                <Tooltip {...CHART_TOOLTIP} formatter={(v: any) => fmtMoney(v)} />
                <Area type="monotone" dataKey="Заработок" stroke="#10b981" strokeWidth={2.5}
                  fill="url(#gArea)" dot={{ r: 3 }} activeDot={{ r: 5 }} />
              </AreaChart>
            </ResponsiveContainer>
          ) : <Empty text="Нет данных" />}
        </Card>

        <Card>
          <h3 className="font-semibold mb-4">Результаты собраний</h3>
          {s.meetings_success + s.meetings_failure > 0 ? (
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie data={[{ name: 'Успешные', value: s.meetings_success },
                            { name: 'Неуспешные', value: s.meetings_failure }]}
                     dataKey="value" innerRadius={55} outerRadius={85} paddingAngle={3}
                     cornerRadius={6} label={{ fontSize: 11 }}>
                  {[0, 1].map((i) => <Cell key={i} fill={i === 0 ? '#10b981' : '#ef4444'} />)}
                </Pie>
                <Tooltip {...CHART_TOOLTIP} />
                <Legend iconType="circle" iconSize={8} />
              </PieChart>
            </ResponsiveContainer>
          ) : <Empty text="Нет завершённых собраний" />}
        </Card>

        <Card>
          <h3 className="font-semibold mb-4">Типы собраний</h3>
          {data.charts.meeting_types.length ? (
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={data.charts.meeting_types} layout="vertical">
                <XAxis type="number" allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" width={150} fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip {...CHART_TOOLTIP} cursor={{ fill: 'rgba(59,130,246,0.06)' }} />
                <Bar dataKey="count" name="Собраний" fill="#3b82f6" radius={[0, 6, 6, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty text="Нет данных" />}
        </Card>

        <Card>
          <h3 className="font-semibold mb-4">Результаты работы сотрудников</h3>
          {data.charts.employees.length ? (
            <table className="w-full">
              <thead><tr><th className="table-th">Сотрудник</th><th className="table-th">Собраний</th>
                <th className="table-th">Успешных</th></tr></thead>
              <tbody>
                {data.charts.employees.map((e: any) => (
                  <tr key={e.id}>
                    <td className="table-td"><Link className="text-blue-600 hover:underline"
                      to={'/employees/' + e.id}>{e.name}</Link></td>
                    <td className="table-td">{e.meetings}</td>
                    <td className="table-td">{e.success}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty text="Нет данных" />}
        </Card>

        <Card>
          <h3 className="font-semibold mb-4">Долги по заказчикам</h3>
          <CompanyDebts />
        </Card>

        <Card>
          <h3 className="font-semibold mb-4">Заработок сотрудников</h3>
          <EmployeeEarnings />
        </Card>

        <Card>
          <h3 className="font-semibold mb-4">Последние события</h3>
          {data.recent.length ? (
            <ul className="space-y-3">
              {data.recent.slice(0, recentLimit).map((r: any) => (
                <li key={r.id} className="flex gap-3 text-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                  <div>
                    <div className="text-slate-700">{r.description}</div>
                    <div className="text-xs text-slate-400">{fmtDateTime(r.created)}</div>
                  </div>
                </li>
              ))}
            </ul>
          ) : <Empty text="Событий пока нет" />}
          {data.recent.length >= recentLimit && (
            <button className="btn-secondary mt-3 w-full" onClick={() => setRecentLimit((l) => l + 10)}>
              Показать ещё 10
            </button>
          )}
        </Card>
      </div>
    </div>
  );
}


function CompanyDebts() {
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get('/dashboard/companies-debts').then((d: any) => setItems(d.items)).catch((e) => setErr(e.message));
  }, []);
  if (err) return <div className="text-sm text-rose-600">{err}</div>;
  if (!items.length) return <Empty text="Заказчиков пока нет" />;
  return (
    <table className="w-full">
      <thead><tr><th className="table-th">Заказчик</th><th className="table-th">Собраний</th>
        <th className="table-th">Начислено</th><th className="table-th">Получено</th><th className="table-th">Долг</th></tr></thead>
      <tbody>
        {items.map((c: any) => (
          <tr key={c.name}>
            <td className="table-td font-medium">{c.name}</td>
            <td className="table-td">{c.meetings}</td>
            <td className="table-td">{fmtMoney(c.accrued)}</td>
            <td className="table-td text-emerald-600">{fmtMoney(c.received)}</td>
            <td className={'table-td font-medium ' + (c.debt > 0 ? 'text-rose-600' : 'text-slate-400')}>{fmtMoney(c.debt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function EmployeeEarnings() {
  const [items, setItems] = useState<any[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get('/dashboard/employees-earnings').then((d: any) => setItems(d.items)).catch((e) => setErr(e.message));
  }, []);
  if (err) return <div className="text-sm text-rose-600">{err}</div>;
  if (!items.length) return <Empty text="Сотрудников пока нет" />;
  return (
    <div>
      <table className="w-full">
        <thead><tr><th className="table-th">Сотрудник</th><th className="table-th">Выплачено</th>
          <th className="table-th">Ожидает оплаты</th><th className="table-th">Может заработать</th><th className="table-th">Задач в работе</th></tr></thead>
        <tbody>
          {items.map((e: any) => (
            <tr key={e.id}>
              <td className="table-td"><Link className="text-blue-600 hover:underline" to={'/employees/' + e.id}>{e.name}</Link></td>
              <td className="table-td text-emerald-600">{fmtMoney(e.paid)}</td>
              <td className="table-td text-amber-600">{fmtMoney(e.waiting)}</td>
              <td className="table-td font-medium">{fmtMoney(e.potential)}</td>
              <td className="table-td">{e.tasks_open}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-slate-400">
        «Может заработать» — сумма невыплаченных вознаграждений по всем задачам сотрудника:
        он получит это, если задачи будут выполнены и заказчики всё оплатят.
      </p>
    </div>
  );
}
