import React, { useEffect, useState, useCallback } from 'react';
import { api } from '../api';
import { Card, Field, ErrorBanner, OkBanner, Modal, Empty, confirmDialog } from '../ui';

export default function Settings() {
  const [tab, setTab] = useState('general');
  const [s, setS] = useState<any>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [types, setTypes] = useState<any[]>([]);
  const [newType, setNewType] = useState<any>({ name: '', default_price: '' });
  const [editType, setEditType] = useState<any>(null);
  const [backups, setBackups] = useState<any[]>([]);
  const [restoreName, setRestoreName] = useState<string | null>(null);
  const [ok, setOkState] = useState('');
  // ok объявлен ниже как useState('') — переиспользуем его

  const load = useCallback(() => {
    api.get('/settings').then(setS).catch((e) => setErr(e.message));
    api.get('/meeting-types').then((d: any) => setTypes(d.items)).catch(() => {});
    api.get('/backup/list').then((d: any) => setBackups(d.items)).catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function saveSettings() {
    setErr(''); setOk('');
    try { await api.put('/settings', s); setOk('Настройки сохранены'); load(); }
    catch (e: any) { setErr(e.message); }
  }

  async function addType() {
    setErr(''); setOk('');
    try {
      await api.post('/meeting-types', newType);
      setNewType({ name: '', default_price: '' });
      setOk('Тип добавлен'); load();
    } catch (e: any) { setErr(e.message); }
  }

  async function saveType(f: any) {
    setErr(''); setOk('');
    try { await api.put('/meeting-types/' + f.id, f); setEditType(null); setOk('Тип сохранён'); load(); }
    catch (e: any) { setErr(e.message); }
  }

  async function delType(id: number) {
    if (!confirmDialog('Удалить тип собрания?')) return;
    try { await api.del('/meeting-types/' + id); load(); }
    catch (e: any) { setErr(e.message); }
  }

  async function makeBackup() {
    setErr(''); setOk('');
    try { const r = await api.post('/backup/create?label=manual', {}); setOk('Резервная копия создана: ' + r.name); load(); }
    catch (e: any) { setErr(e.message); }
  }

  async function restore() {
    if (!restoreName) return;
    setErr(''); setOk('');
    try {
      await api.post('/backup/restore', { name: restoreName });
      setRestoreName(null);
      setOk('База восстановлена. Обновите страницу.');
    } catch (e: any) { setErr(e.message); }
  }

  async function resetAll() {
    if (!confirmDialog('ВНИМАНИЕ: будут удалены ВСЕ данные — дома, заказчики, собрания, платежи, задачи, сотрудники, реестры квартир, события.\n\nПеред удалением автоматически сохранится страховочная копия в разделе «Резервное копирование».\n\nПродолжить?')) return;
    if (!confirmDialog('Точно удалить всё без возможности отмены в программе? (копия останется в папке backups)')) return;
    setErr(''); setOk('');
    try {
      const r: any = await api.post('/admin/reset', {});
      setOk('База очищена. Страховочная копия: ' + (r.backup || 'не создана') + '. Обновите страницу.');
    } catch (e: any) { setErr(e.message); }
  }

  const TABS = [
    { id: 'general', name: 'Общие настройки' },
    { id: 'types', name: 'Типы собраний' },
    { id: 'backup', name: 'Резервное копирование' },
    { id: 'danger', name: 'Очистка данных' }
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Настройки</h1>
        <p className="text-sm text-slate-400">Параметры приложения</p>
      </div>

      <ErrorBanner message={err} />
      <OkBanner message={ok} />

      <div className="flex gap-2 flex-wrap">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'btn' : 'btn-secondary'} onClick={() => setTab(t.id)}>{t.name}</button>
        ))}
      </div>

      {tab === 'general' && s && (
        <div className="grid lg:grid-cols-2 gap-4">
          <Card>
            <h3 className="font-semibold mb-4">Общие настройки</h3>
            <div className="space-y-4">
              <Field label="Название приложения"><input className="input" value={s.app_name} onChange={(e) => setS({ ...s, app_name: e.target.value })} /></Field>
              <Field label="Налоговая ставка (%)"><input type="number" step="0.5" className="input" value={s.tax_rate} onChange={(e) => setS({ ...s, tax_rate: e.target.value })} /></Field>
              <Field label="Автоматическое резервное копирование (раз в N дней)"><input type="number" className="input" value={s.backup_days} onChange={(e) => setS({ ...s, backup_days: e.target.value })} /></Field>
              <button className="btn" onClick={saveSettings}>Сохранить настройки</button>
            </div>
          </Card>
          <Card>
            <h3 className="font-semibold mb-4">О программе</h3>
            <ul className="text-sm text-slate-500 space-y-2">
              <li>МКД ПРО — локальная CRM для учёта собраний МКД.</li>
              <li>Все данные хранятся локально в папке database/mkd.db.</li>
              <li>Резервные копии — в папке backups/.</li>
              <li>Календарь: собрания (красный), ГЖИ (синий), «можно звонить» — зелёный через 10 рабочих дней.</li>
            </ul>
          </Card>
        </div>
      )}

      {tab === 'types' && (
        <Card>
          <h3 className="font-semibold mb-2">Типы собраний</h3>
          <p className="text-xs text-slate-400 mb-3">Типовая стоимость подставляется автоматически при создании собрания.</p>
          <div className="flex flex-wrap gap-2 mb-4">
            <input className="input !w-72" placeholder="Новый тип собрания" value={newType.name}
              onChange={(e) => setNewType({ ...newType, name: e.target.value })} />
            <input className="input !w-40" placeholder="Типовая стоимость, ₽" type="number" value={newType.default_price}
              onChange={(e) => setNewType({ ...newType, default_price: e.target.value })} />
            <button className="btn" onClick={addType}>Добавить</button>
          </div>
          <ul className="space-y-2">
            {types.map((t: any) => (
              <li key={t.id} className="flex items-center justify-between border-t border-slate-100 pt-2 text-sm">
                <span>{t.name} {t.default_price ? <span className="text-slate-400">· типовая цена {t.default_price} ₽</span> : ''}</span>
                <span className="space-x-3">
                  <button className="text-blue-600 text-xs hover:underline" onClick={() => setEditType(t)}>изменить</button>
                  <button className="text-rose-500 text-xs hover:underline" onClick={() => delType(t.id)}>удалить</button>
                </span>
              </li>
            ))}
          </ul>
          {types.length === 0 && <Empty text="Типов нет" />}
        </Card>
      )}

      {tab === 'backup' && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold">Резервные копии</h3>
            <button className="btn" onClick={makeBackup}>+ Создать копию</button>
          </div>
          <table className="w-full">
            <thead><tr><th className="table-th">Файл</th><th className="table-th">Создан</th>
              <th className="table-th">Размер</th><th className="table-th">Действия</th></tr></thead>
            <tbody>
              {backups.map((b: any) => (
                <tr key={b.name}>
                  <td className="table-td font-mono text-xs">{b.name}</td>
                  <td className="table-td">{new Date(b.created).toLocaleString('ru-RU')}</td>
                  <td className="table-td">{Math.round(b.size / 1024)} КБ</td>
                  <td className="table-td space-x-3">
                    <a className="text-blue-600 text-xs hover:underline" href={'/api/backup/download?name=' + b.name}>Скачать</a>
                    <button className="text-amber-600 text-xs hover:underline"
                      onClick={() => setRestoreName(b.name)}>Восстановить</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {backups.length === 0 && <Empty text="Копий пока нет" />}
        </Card>
      )}

      {tab === 'danger' && (
        <Card>
          <h3 className="font-semibold mb-2 text-rose-600">Опасная зона</h3>
          <p className="text-sm text-slate-500 mb-4">
            Полная очистка удаляет: дома, заказчиков, собрания (вместе с платежами и комментариями),
            задачи и вознаграждения, сотрудников, реестры квартир, события календаря и журнал действий.
            Остаются: настройки, типы собраний, пользователи.
            Перед очисткой автоматически создаётся страховочная копия базы в разделе «Резервное копирование».
          </p>
          <button className="btn-danger" onClick={resetAll}>🗑 Очистить все данные</button>
        </Card>
      )}

      <Modal open={!!editType} title="Тип собрания" onClose={() => setEditType(null)}>
        {editType && (
          <div>
            <Field label="Название"><input className="input" value={editType.name}
              onChange={(e) => setEditType({ ...editType, name: e.target.value })} /></Field>
            <div className="mt-3"><Field label="Типовая стоимость, ₽">
              <input type="number" className="input" value={editType.default_price || ''}
                onChange={(e) => setEditType({ ...editType, default_price: e.target.value })} /></Field></div>
            <div className="mt-4 flex justify-end"><button className="btn" onClick={() => saveType(editType)}>Сохранить</button></div>
          </div>
        )}
      </Modal>

      <Modal open={!!restoreName} title="Восстановление базы данных" onClose={() => setRestoreName(null)}>
        <p className="text-sm text-slate-600">
          Текущие данные будут заменены содержимым копии <b className="font-mono">{restoreName}</b>.
          Перед восстановлением система автоматически сохранит страховочную копию текущей базы.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setRestoreName(null)}>Отмена</button>
          <button className="btn" onClick={restore}>Восстановить</button>
        </div>
      </Modal>
    </div>
  );
}
