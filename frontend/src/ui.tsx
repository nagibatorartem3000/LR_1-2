import React from 'react';

export function Card(props: any) {
  return <div className={'card p-5 ' + (props.className || '')}>{props.children}</div>;
}

export function StatCard(props: { icon: string; label: string; value: string; trend?: string; tone?: string }) {
  const tone = props.tone || 'blue';
  const tones: any = {
    blue: 'bg-blue-50 text-blue-600', green: 'bg-emerald-50 text-emerald-600',
    red: 'bg-rose-50 text-rose-600', amber: 'bg-amber-50 text-amber-600',
    violet: 'bg-violet-50 text-violet-600', teal: 'bg-teal-50 text-teal-600'
  };
  return (
    <div className="card px-3.5 py-3 flex items-center gap-3">
      <div className={'w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 ' + tones[tone]}>
        {props.icon}
      </div>
      <div className="min-w-0">
        <div className="text-lg font-semibold text-slate-800 leading-tight truncate">{props.value}</div>
        <div className="text-[11px] text-slate-400 truncate">{props.label}</div>
      </div>
      {props.trend && <div className="ml-auto text-xs text-emerald-500 shrink-0">{props.trend}</div>}
    </div>
  );
}

export function Modal(props: { open: boolean; title: string; onClose: () => void; children: any; wide?: boolean }) {
  if (!props.open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4"
         onClick={props.onClose}>
      <div className={'bg-white rounded-2xl w-full my-8 ' + (props.wide ? 'max-w-3xl' : 'max-w-xl')}
           onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h3 className="text-lg font-semibold">{props.title}</h3>
          <button className="text-slate-400 hover:text-slate-600 text-xl" onClick={props.onClose}>×</button>
        </div>
        <div className="p-6">{props.children}</div>
      </div>
    </div>
  );
}

const STATUS_LABELS: any = {
  house: { potential: 'Потенциальный', active: 'В работе', done: 'Успешно',
           failed: 'Неуспешно', archived: 'Архивный' },
  meeting: { scheduled: 'Запланировано', preparation: 'Подготовка', in_work: 'В работе',
             done: 'Проведено', completed: 'Завершено', canceled: 'Отменено' },
  task: { not_started: 'Не начата', in_work: 'В работе', waiting: 'Ожидает',
          completed: 'Выполнена', canceled: 'Отменена' },
  priority: { low: 'Низкий', normal: 'Обычный', high: 'Высокий', urgent: 'Срочный' },
  result: { success: 'Успешное', failure: 'Неуспешное' },
  gzhi: { submitted: 'Сдано', accepted: 'Принято', rejected: 'Отказано', suspended: 'Приостановлено' }
};

const STATUS_COLORS: any = {
  potential: 'bg-amber-100 text-amber-700', active: 'bg-emerald-100 text-emerald-700',
  done: 'bg-emerald-100 text-emerald-700', failed: 'bg-rose-100 text-rose-600',
  archived: 'bg-slate-100 text-slate-500',
  scheduled: 'bg-blue-100 text-blue-700', preparation: 'bg-indigo-100 text-indigo-700',
  in_work: 'bg-blue-100 text-blue-700', done: 'bg-violet-100 text-violet-700',
  completed: 'bg-emerald-100 text-emerald-700', canceled: 'bg-rose-100 text-rose-600',
  not_started: 'bg-slate-100 text-slate-600', waiting: 'bg-amber-100 text-amber-700',
  low: 'bg-slate-100 text-slate-600', normal: 'bg-blue-100 text-blue-700',
  high: 'bg-amber-100 text-amber-700', urgent: 'bg-rose-100 text-rose-600',
  success: 'bg-emerald-100 text-emerald-700', failure: 'bg-rose-100 text-rose-600',
  submitted: 'bg-blue-100 text-blue-700', accepted: 'bg-emerald-100 text-emerald-700',
  rejected: 'bg-rose-100 text-rose-600', suspended: 'bg-amber-100 text-amber-700'
};

export function Badge(props: { kind: 'house' | 'meeting' | 'task' | 'priority' | 'result' | 'gzhi'; value?: string }) {
  if (!props.value) return <span className="text-slate-300">—</span>;
  return (
    <span className={'badge ' + (STATUS_COLORS[props.value] || 'bg-slate-100 text-slate-600')}>
      {STATUS_LABELS[props.kind]?.[props.value] || props.value}
    </span>
  );
}

export function Field(props: { label: string; children: any; className?: string }) {
  return (
    <div className={props.className || ''}>
      <label className="label">{props.label}</label>
      {props.children}
    </div>
  );
}

export function ErrorBanner(props: { message: string }) {
  if (!props.message) return null;
  return <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 text-sm">{props.message}</div>;
}

export function OkBanner(props: { message: string }) {
  if (!props.message) return null;
  return <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 text-sm">{props.message}</div>;
}

export function Empty(props: { text: string }) {
  return <div className="text-center text-slate-400 text-sm py-10">{props.text}</div>;
}

export function confirmDialog(text: string): boolean {
  return window.confirm(text);
}
