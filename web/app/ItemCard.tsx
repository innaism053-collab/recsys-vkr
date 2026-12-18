import type { Item } from "@/lib/db";
export default function ItemCard({ item }: { item: Item }) {
  return (
    <a className="card" href={`/item/${item.item_id}`}>
      <div className="thumb">фото</div>
      <div>{item.title}</div>
      <div className="muted">{item.category_id != null ? `Категория ${item.category_id}` : "Без категории"}</div>
      {item.price && <b>{Number(item.price).toLocaleString("ru-RU")} ₽</b>}
    </a>
  );
}
