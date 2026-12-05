import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';

const NAV = [
  { to: '/', icon: '📅', label: 'Главная' },
  { to: '/analytics', icon: '📊', label: 'Аналитика' },
  { to: '/houses', icon: '🏢', label: 'Дома' },
  { to: '/meetings', icon: '📋', label: 'Собрания' },
  { to: '/tasks', icon: '✅', label: 'Задачи' },
  { to: '/employees', icon: '👥', label: 'Сотрудники' },
  { to: '/companies', icon: '🏦', label: 'Заказчики' },
  { to: '/works', icon: '🔧', label: 'Виды работ' },
  { to: '/settings', icon: '⚙️', label: 'Настройки' }
];

export default function Layout(props: { children: any }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const loc = useLocation();

  function search(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    nav('/houses?q=' + encodeURIComponent(q));
  }

  return (
    <div className="min-h-screen flex">
      <aside className={'fixed lg:static z-40 inset-y-0 left-0 w-60 bg-white border-r border-slate-100 ' +
        'flex flex-col transition-transform lg:translate-x-0 ' + (open ? 'translate-x-0' : '-translate-x-full')}>
        <div className="px-5 py-5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">М</div>
          <div>
            <div className="font-semibold">МКД ПРО</div>
            <div className="text-[10px] text-slate-400">Управление. Аналитика. Результат.</div>
          </div>
        </div>
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}
              onClick={() => setOpen(false)}
              className={({ isActive }) => 'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ' +
                (isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50')}>
              <span>{n.icon}</span>{n.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4">
          <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
            Нужна помощь?
            <div className="font-medium text-slate-700 mt-1">Смотрите README.md в папке проекта</div>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 bg-white/80 backdrop-blur border-b border-slate-100">
          <div className="flex items-center gap-4 px-4 lg:px-8 py-3">
            <button className="lg:hidden btn-secondary !px-3" onClick={() => setOpen(!open)}>☰</button>
            <form onSubmit={search} className="flex-1 max-w-xl">
              <input className="input" placeholder="Поиск по домам, собраниям, задачам…"
                     value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-sm font-semibold">А</div>
              <div className="hidden sm:block">
                <div className="text-sm font-medium">Администратор</div>
                <div className="text-xs text-slate-400">Локальный режим</div>
              </div>
            </div>
          </div>
        </header>
        <main className="p-4 lg:p-8 max-w-7xl mx-auto">{props.children}</main>
      </div>
    </div>
  );
}
","uri":"repo://nagibatorartem3000/LR_1-2/sha/cb08c290129bf73fca5ee349697d110a070ddd8f/contents/frontend/src/Layout.tsx"},"type":"resource"}]}}