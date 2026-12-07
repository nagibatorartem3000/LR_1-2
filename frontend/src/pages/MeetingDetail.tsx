import React, { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api, fmtMoney, fmtDate, fmtDateTime } from '../api';
import { Card, Badge, Empty, ErrorBanner, Modal, Field, confirmDialog } from '../ui';
import { MeetingForm } from './Meetings';

export default function MeetingDetail() {
  const { id } = useParams();
  const [m, setM] = useState<any>(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState({ open: false, amount: '', paid_at: '', comment: '' });
  const [res, setRes] = useState({ open: false, result: 'success', result_note: '' });
  const [gz, setGz] = useState({ status: '', date: '' });
  const [newComment, setNewComment] = useState('');
  const nav = useNavigate();

  const load = useCallback(() => {
    api.get('/meetings/' + id).then(setM).catch((e) => setErr(e.message));
  }, [id]);
  useEffect(load, [load]);
  useEffect(() => {
    if (m) setGz({ status: m.gzhi_status || '', date: m.gzhi_status_date || '' });
  }, [m && m.id, m && m.gzhi_status, m && m.gzhi_status_date]);

  if (err && !m) return <ErrorBanner message={err} />;
  if (!m) return <div className="text-slate-400 text-sm">Загрузка…</div>;

  function archive() {
    if (!confirmDialog('Переместить собрание в архив / вернуть из архива?')) return;
    api.post('/meetings/' + id + '/archive', {}).then(load).catch((e) => setErr(e.message));
  }

  async function savePayment() {
    setErr('');
    try {
      await api.post('/payments', { meeting_id: m.id, amount: pay.amount,
        paid_at: pay.paid_at || undefined, comment: pay.comment });
      setPay({ open: false, amount: '', paid_at: '', comment: '' });
      load();
    } catch (e: any) { setErr(e.message); }
  }

  function removeMeeting() {
    if (!confirmDialog('Удалить собрание? Если по нему есть платежи, удаление будет заблокировано.')) return;
    api.del('/meetings/' + id).then(() => nav('/meetings')).catch((e) => setErr(e.message));
  }

  async function addComment() {
    if (!newComment.trim()) return;
    try {
      await api.post('/meetings/' + id + '/comments', { text: newComment });
      setNewComment('');
      load();
    } catch (e: any) { setErr(e.message); }
  }

  async function delComment(commentId: number) {
    if (!confirmDialog('Удалить комментарий?')) return;
    await api.del('/meetings/comments/' + commentId);
    load();
  }

  async function saveGzhi() {
    setErr('');
    try {
      await api.put('/meetings/' + m.id, { gzhi_status: gz.status, gzhi_status_date: gz.date || null });
      load();
    } catch (e: any) { setErr(e.message); }
  }

  async function saveResult() {
    setErr('');
    try {
      await api.post('/meetings/' + m.id + '/result', { result: res.result, result_note: res.result_note });
      setRes({ ...res, open: false });
      load();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/meetings" className="text-sm text-blue-600 hover:underline">← Все собрания</Link>
          <h1 className="text-2xl font-semibold mt-1">Собрание №{m.id}: {m.title}</h1>
          <p className="text-sm text-slate-400">{m.house_address} · {fmtDate(m.date)} {m.time || ''}</p>
          <div className="mt-2 flex gap-2">
            <Badge kind="meeting" value={m.status} />
            <Badge kind="result" value={m.result} />
            {m.archived && <span className="badge bg-slate-200 text-slate-600">В архиве</span>}
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={() => setRes({ open: true, result: m.result || 'success', result_note: m.result_note || '' })}>
            🏁 Зафиксировать результат
          </button>
          <button className="btn-secondary" onClick={() => setEdit(true)}>✏️ Редактировать</button>
          <button className="btn-secondary" onClick={archive}>🗄 Архив</button>
          <button className="btn-secondary" onClick={() => window.open('/api/reports/meeting/' + id, '_blank')}>📄 Отчёт</button>
          <button className="btn-danger" onClick={removeMeeting}>🗑 Удалить</button>
        </div>
      </div>

      <ErrorBanner message={err} />

      <div className="grid lg:grid-cols-3 gap-4">
        <Card>
          <h3 className="font-semibold mb-3">Информация</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-400">Тип</dt><dd>{m.type_name || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Дом</dt><dd><Link className="text-blue-600" to={'/houses/' + m.house_id}>{m.house_address}</Link></dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Заказчик</dt><dd>{m.company_name || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Ответственный</dt><dd>{m.responsible_name || '—'}</dd></div>
          </dl>
          {m.comment && <p className="mt-3 text-sm text-slate-500">{m.comment}</p>}
          <h4 className="font-medium mt-4 mb-2 text-sm">Участники</h4>
          {m.employees.length ? (
            <div className="flex flex-wrap gap-2">
              {m.employees.map((e: any) => (
                <Link key={e.id} to={'/employees/' + e.id}
                  className="px-3 py-1.5 rounded-full text-xs bg-slate-100 hover:bg-slate-200">{e.name}</Link>
              ))}
            </div>
          ) : <Empty text="Не указаны" />}
        </Card>

        <Card>
          <h3 className="font-semibold mb-3">Финансы</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-400">Стоимость</dt><dd className="font-medium">{fmtMoney(m.cost)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Начислено</dt><dd>{fmtMoney(m.accrued)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Получено</dt><dd className="text-emerald-600">{fmtMoney(m.received)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-400">Остаток долга</dt><dd className={'font-medium ' + (m.debt > 0 ? 'text-rose-600' : 'text-emerald-600')}>{fmtMoney(m.debt)}</dd></div>
          </dl>
          <button className="btn w-full mt-4" onClick={() => setPay({ open: true, amount: '', paid_at: '', comment: '' })}>
            + Добавить платёж
          </button>
          {m.payments && m.payments.length > 0 && (
            <ul className="mt-4 space-y-2 text-sm">
              {m.payments.map((p: any) => (
                <li key={p.id} className="flex justify-between items-center border-t border-slate-100 pt-2">
                  <span>{fmtDate(p.paid_at)}: <b>{fmtMoney(p.amount)}</b></span>
                  <button className="text-rose-500 text-xs hover:underline"
                    onClick={() => { if (confirmDialog('Удалить платёж?')) api.del('/payments/' + p.id).then(load); }}>удалить</button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold">Задачи</h3>
            <Link className="text-sm text-blue-600 hover:underline" to={'/tasks?meeting_id=' + m.id}>Все задачи →</Link>
          </div>
          {m.tasks && m.tasks.length ? (
            <ul className="space-y-2 text-sm">
              {m.tasks.map((t: any) => (
                <li key={t.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{t.title}</span>
                  <Badge kind="task" value={t.status} />
                </li>
              ))}
            </ul>
          ) : <Empty text="Задач нет" />}
          {m.result && (
            <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">
              <b>Результат:</b> {m.result === 'success' ? 'Успешное' : 'Неуспешное'}
              {m.result_note && <div className="text-slate-500 mt-1">{m.result_note}</div>}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold">ГЖИ</h3>
          {m.gzhi_status && <Badge kind="gzhi" value={m.gzhi_status} />}
        </div>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-slate-400">Дата сдачи</dt>
            <dd>{fmtDate(m.gzhi_date) || '—'}</dd></div>
          {m.gzhi_status === 'suspended' && m.gzhi_status_date && (
            <div className="flex justify-between"><dt className="text-slate-400">Приостановлено до</dt>
              <dd>{fmtDate(m.gzhi_status_date)}</dd></div>)}
        </dl>
        <div className="grid sm:grid-cols-2 gap-3 mt-3">
          <Field label="Статус ГЖИ">
            <select className="input" value={gz.status} onChange={(e) => setGz({ ...gz, status: e.target.value })}>
              <option value="">— не указан —</option>
              <option value="submitted">Сдано</option>
              <option value="accepted">Принято</option>
              <option value="rejected">Отказано</option>
              <option value="suspended">Приостановлено</option>
            </select>
          </Field>
          {gz.status === 'suspended' && (
            <Field label="Приостановлено до (дата)">
              <input type="date" className="input" value={gz.date || ''}
                onChange={(e) => setGz({ ...gz, date: e.target.value })} />
            </Field>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          «Принято» — собрание считается успешным, «Отказано» — неуспешным. Статус дома обновится автоматически.
        </p>
        <button className="btn mt-3" onClick={saveGzhi}>Сохранить статус ГЖИ</button>
      </Card>

      <Card>
        <h3 className="font-semibold mb-3">Комментарии ({m.comments ? m.comments.length : 0})</h3>
        <div className="flex gap-2 mb-4">
          <input className="input" placeholder="Новый комментарий… (Enter — добавить)"
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            onKeyDown={(e: any) => { if (e.key === 'Enter') addComment(); }} />
          <button className="btn" onClick={addComment}>Добавить</button>
        </div>
        {m.comments && m.comments.length ? (
          <ul className="space-y-2 text-sm">
            {m.comments.map((c: any) => (
              <li key={c.id} className="border-t border-slate-100 pt-2 flex items-start justify-between gap-3">
                <div>
                  <div>{c.text}</div>
                  <div className="text-xs text-slate-400">{fmtDateTime(c.created)}{c.author ? ' · ' + c.author : ''}</div>
                </div>
                <button className="text-rose-500 text-xs hover:underline shrink-0"
                  onClick={() => delComment(c.id)}>удалить</button>
              </li>
            ))}
          </ul>
        ) : <Empty text="Комментариев пока нет" />}
      </Card>

      <Card>
        <h3 className="font-semibold mb-3">История действий</h3>
        {m.logs && m.logs.length ? (
          <ul className="space-y-2 text-sm">
            {m.logs.map((l: any) => (
              <li key={l.id}>{l.description}
                <span className="block text-xs text-slate-400">{fmtDateTime(l.created)}{l.user ? ' · ' + l.user : ''}</span></li>
            ))}
          </ul>
        ) : <Empty text="История пуста" />}
      </Card>

      <Modal open={edit} title="Редактировать собрание" onClose={() => setEdit(false)} wide>
        <MeetingForm initial={m} onSaved={() => { setEdit(false); load(); }} />
      </Modal>

      <Modal open={pay.open} title="Добавить платёж" onClose={() => setPay({ ...pay, open: false })}>
        <p className="text-xs text-slate-400 mb-2">Остаток задолженности: {fmtMoney(m.debt)}</p>
        <Field label="Сумма, ₽"><input className="input" type="number" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
        <div className="mt-3"><Field label="Дата платежа"><input className="input" type="date" value={pay.paid_at} onChange={(e) => setPay({ ...pay, paid_at: e.target.value })} /></Field></div>
        <div className="mt-3"><Field label="Комментарий"><input className="input" value={pay.comment} onChange={(e) => setPay({ ...pay, comment: e.target.value })} /></Field></div>
        <div className="mt-4 flex justify-end"><button className="btn" onClick={savePayment}>Сохранить платёж</button></div>
      </Modal>

      <Modal open={res.open} title="Результат собрания" onClose={() => setRes({ ...res, open: false })}>
        <Field label="Результат">
          <select className="input" value={res.result} onChange={(e) => setRes({ ...res, result: e.target.value })}>
            <option value="success">Успешное</option>
            <option value="failure">Неуспешное</option>
          </select>
        </Field>
        <div className="mt-3"><Field label="Пояснение результата">
          <textarea className="input" rows={3} value={res.result_note} onChange={(e) => setRes({ ...res, result_note: e.target.value })} /></Field></div>
        <div className="mt-4 flex justify-end"><button className="btn" onClick={saveResult}>Сохранить</button></div>
      </Modal>
    </div>
  );
}
