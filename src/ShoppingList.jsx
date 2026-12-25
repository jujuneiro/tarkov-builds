import { shoppingList } from './personalBuild.js';
import { TRADERS } from './playerProfile.js';
import './ShoppingList.css';

const rubles = value => value.toLocaleString('ru-RU') + ' ₽';

export default function ShoppingList({ economy, validation, mode, loadedAt }) {
  const list = validation.valid && shoppingList(economy);
  return <section className="shopping">
    <div className="shopping-title"><b>Список покупок</b><small>{mode.toUpperCase()}</small></div>
    {list ? <>
      <ol>{list.rows.map(row => {
        const source = row.source === 'flea' ? 'Барахолка' : TRADERS.find(t => t.id === row.trader)?.name;
        const unit = row.currency === 'RUB' ? rubles(row.price) : row.originalPrice + ' ' + row.currency;
        return <li key={row.id}>
          <span title={row.name}>{row.shortName}</span><strong>{rubles(row.subtotal)}</strong>
          <small>{source} · {row.count} × {unit}</small>
        </li>;
      })}</ol>
      <div className="shopping-total">Итого <b>{rubles(list.total)}</b></div>
      <p>Загрузка цен — {new Date(loadedAt).toLocaleString('ru-RU')}. Остатки и цены могут измениться. Личные покупки за текущий цикл торговца неизвестны.</p>
    </> : <p>{validation.valid
      ? 'Не все покупки подтверждены. Проверь профиль, доступность и лимиты предложений.'
      : 'Для списка нужен совместимый комплект с обязательными деталями.'}</p>}
  </section>;
}
