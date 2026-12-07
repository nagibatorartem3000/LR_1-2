import React, { useEffect, useState, useCallback } from 'react';
import { api, fmtMoney, fmtDate } from '../api';
import { Card, Modal, Field, ErrorBanner, OkBanner, Empty, confirmDialog } from '../ui';

const EMPTY = { name: '', contact_person: '', phone: '', email: '', comment: '' };

export default function Companies() {
  const [data, setData] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState('');
  const [detail, setDetail] = useState<any>(null);
  const [pay, setPay] = useState<any>(null); // {amount, paid_at, allow_partial}
  const [payResult, setPayResult] = useState<any>(null);
  const [pErr, setPErr] = useState('');

  const load = useCallback(() => {
    api.get('/companies').then(setData).catch((e) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  async function save() {
    setErr('');
    try { await api.post('/companies', f); setOpen(false); setF(EMPTY); load(); }
    catch (e: any) { setErr(e.message); }
  }

  function removeCompany(c: any) {
    if (!confirmDialog('Удалить заказчика «' + c.name + '»? Если с ним связаны дома, удаление будет заблокировано.')) return;
    api.del('/companies/' + c.id).then(load).catch((e) => setErr(e.message));
  }

  async function openDetail(id: number) {
    try { setDetail(await api.get('/companies/' + id)); } catch (e: any) { setErr(e.message); }
  }

  async function previewOrPay(confirmIt: boolean) {
    setPErr('');
    try {
      const r = await api.post('/payments/company', {
        company_id: detail.company.id, amount: pay.amount,
        paid_at: pay.paid_at || undefined, allow_partial: pay.allow_partial,
        _confirm: confirmIt
      });
      setPayResult(r);
      const d = await api.get('/companies/' + detail.company.id);
      setDetail(d);
      load();
    } catch (e: any) { setPErr(e.message); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Заказчики</h1>
          <p className="text-sm text-slate-400">Справочник заказчиков (управляющих компаний) и расчёты по ним</p>
        </div>
        <button className="btn" onClick={() => setOpen(true)}>+ Добавить заказчика</button>
      </div>
      <ErrorBanner message={err} />

      <Card className="!p-0 overflow-x-auto">
        <table className="w-full min-w-[860px]">
          <thead><tr>
            <th className="table-th">Название</th><th className="table-th">Контакт</th>
            <th className="table-th">Домов</th><th className="table-th">Собраний</th>
            <th className="table-th">Начислено</th><th className="table-th">Получено</th>
            <th className="table-th">Долг</th><th className="table-th"></th>
          </tr></thead>
          <tbody>
            {data && data.items.map((c: any) => (
              <tr key={c.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => openDetail(c.id)}>
                <td className="table-td font-medium text-blue-600">{c.name}</td>
                <td className="table-td">{c.contact_person || '—'}{c.phone ? ', ' + c.phone : ''}</td>
                <td className="table-td">{c.houses_count}</td>
                <td className="table-td">{c.meetings_count}</td>
                <td className="table-td">{fmtMoney(c.accrued)}</td>
                <td className="table-td text-emerald-600">{fmtMoney(c.received)}</td>
                <td className={'table-td ' + (c.debt > 0 ? 'text-rose-600 font-medium' : 'text-slate-400')}>{fmtMoney(c.debt)}</td>
                <td className="table-td text-right">
                  <button className="text-rose-500 text-xs hover:underline"
                    onClick={(e) => { e.stopPropagation(); removeCompany(c); }}>удалить</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 && <Empty text="Заказчиков пока нет" />}
      </Card>

      {/* Карточка УК */}
      <Modal open={!!detail} title={detail ? 'Заказчик: ' + detail.company.name : ''} onClose={() => { setDetail(null); setPay(null); setPayResult(null); }} wide>
        {detail && (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <Card className="!p-3"><div className="text-lg font-semibold">{fmtMoney(detail.finance.accrued)}</div><div className="text-xs text-slate-400">Начислено</div></Card>
              <Card className="!p-3"><div className="text-lg font-semibold text-emerald-600">{fmtMoney(detail.finance.received)}</div><div className="text-xs text-slate-400">Получено</div></Card>
              <Card className="!p-3"><div className="text-lg font-semibold text-rose-600">{fmtMoney(detail.finance.debt)}</div><div className="text-xs text-slate-400">Долг</div></Card>
            </div>
            <div className="text-sm text-slate-600">
              {detail.company.contact_person && <div>Контакт: {detail.company.contact_person}</div>}
              {detail.company.phone && <div>Телефон: {detail.company.phone}</div>}
              {detail.company.email && <div>Email: {detail.company.email}</div>}
            </div>
            <div className="flex gap-2">
              <button className="btn" onClick={() => setPay({ amount: '', paid_at: '', allow_partial: false })}>
                💰 Внести поступление (списание по старым собраниям)
              </button>
              <button className="btn-secondary" onClick={() =>
                window.open('/api/reports/company/' + detail.company.id, '_blank')
              }>📄 Отчёт</button>
            </div>

            {pay && !payResult && (
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="text-xs text-slate-500 mb-2">Программа спишет сумму по самым старым неоплаченным собраниям.</p>
                <Field label="Сумма поступления, ₽"><input type="number" className="input" value={pay.amount}
                  onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
                <div className="mt-2"><Field label="Дата поступления"><input type="date" className="input" value={pay.paid_at}
                  onChange={(e) => setPay({ ...pay, paid_at: e.target.value })} /></Field></div>
                <label className="flex items-center gap-2 mt-2 text-sm">
                  <input type="checkbox" checked={pay.allow_partial}
                    onChange={(e) => setPay({ ...pay, allow_partial: e.target.checked })} />
                  Разрешить частичную оплату последнего собрания
                </label>
                {pErr && <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 px-3 py-2 text-sm">{pErr}</div>}
                <div className="mt-3 flex gap-2 justify-end">
                  <button className="btn-secondary" onClick={() => setPay(null)}>Отмена</button>
                  <button className="btn" onClick={() => previewOrPay(true)}>Провести поступление</button>
                </div>
              </div>
            )}

            {payResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <b className="text-emerald-700">Поступление проведено.</b>
                <div className="mt-2 text-sm">
                  <b>Зачтено по собраниям:</b>
                  <ul className="mt-1">
                    {payResult.allocations.map((a: any) => (
                      <li key={a.meeting_id}>Собрание №{a.meeting_id} ({a.house}): зачтено {fmtMoney(a.paid)}, долг после: {fmtMoney(a.debt_after)}</li>
                    ))}
                  </ul>
                </div>
                <div className="mt-3 text-sm">
                  <b>К переводу сотрудникам (невыплаченные вознаграждения):</b>
                  {payResult.employee_payouts.length ? (
                    <ul className="mt-1">
                      {payResult.employee_payouts.map((e: any) => (
                        <li key={e.employee_id}>{e.name}: {fmtMoney(e.amount)}</li>
                      ))}
                    </ul>
                  ) : <div className="text-slate-500 mt-1">Невыплаченных вознаграждений по этим собраниям нет.</div>}
                </div>
                <div className="mt-3 text-right">
                  <button className="btn-secondary" onClick={() => { setPayResult(null); setPay(null); }}>Закрыть</button>
                </div>
              </div>
            )}

            <div>
              <h4 className="font-semibold text-sm mb-2">Собрания заказчика</h4>
              <table className="w-full text-sm">
                <thead><tr><th className="table-th">Дата</th><th className="table-th">Дом</th><th className="table-th">Стоимость</th>
                  <th className="table-th">Оплачено</th><th className="table-th">Долг</th><th className="table-th">ГЖИ</th></tr></thead>
                <tbody>
                  {detail.meetings.map((m: any) => (
                    <tr key={m.id}>
                      <td className="table-td">{fmtDate(m.date)}</td>
                      <td className="table-td">{m.house}</td>
                      <td className="table-td">{fmtMoney(m.cost)}</td>
                      <td className="table-td text-emerald-600">{fmtMoney(m.received)}</td>
                      <td className={'table-td ' + (m.debt > 0 ? 'text-rose-600' : 'text-slate-400')}>{fmtMoney(m.debt)}</td>
                      <td className="table-td">{fmtDate(m.gzhi_date) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {detail.meetings.length === 0 && <Empty text="Собраний нет" />}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={open} title="Добавить заказчика" onClose={() => setOpen(false)}>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Название *"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Контактное лицо"><input className="input" value={f.contact_person} onChange={(e) => setF({ ...f, contact_person: e.target.value })} /></Field>
          <Field label="Телефон"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Email"><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex justify-end"><button className="btn" onClick={save}>Сохранить</button></div>
      </Modal>
    </div>
  );
}
