import { notFound } from "next/navigation";
import { itemsByIds, similar } from "@/lib/db";
import ItemCard from "../../ItemCard";
import ViewTracker from "./ViewTracker";

export const dynamic = "force-dynamic";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [item] = await itemsByIds([id]);
  if (!item) notFound();
  const sim = await similar(id, 10);
  return (
    <>
      <ViewTracker item={id} />
      <p><a href="/">← на витрину</a></p>
      <h1>{item.title}</h1>
      <p className="muted">{item.category_id != null ? `Категория ${item.category_id}` : "Без категории"}</p>
      <h2>Похожие товары <span className="badge">ItemKNN</span></h2>
      {sim.items.length ? <div className="grid">{sim.items.map(it => <ItemCard key={it.item_id} item={it} />)}</div>
        : <p className="muted">Для этого товара недостаточно данных.</p>}
    </>
  );
}
