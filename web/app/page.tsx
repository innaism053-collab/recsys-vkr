import Showcase from "./Showcase";
import { sql, activeVersion } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Home() {
  const v = await activeVersion();
  let visitors: string[] = [];
  try {
    visitors = (await sql`SELECT visitor_id::text FROM user_recs WHERE model_version = ${v}
                          ORDER BY visitor_id LIMIT 12`).map(r => r.visitor_id as string);
  } catch { /* база ещё не загружена */ }
  if (!v) return <><h1>Витрина интернет-магазина</h1><p className="muted">Модель ещё не загружена в базу данных.</p></>;
  return (
    <>
      <h1>Витрина интернет-магазина</h1>
      <p className="muted">
        Демонстрация рекомендательной системы на обезличенных данных RetailRocket. Названия и цены товаров
        в наборе данных скрыты, поэтому товары показаны по номерам. Выберите посетителя, чтобы увидеть его
        персональные рекомендации, или «нового посетителя», чтобы увидеть рекомендации холодного старта.
      </p>
      <Showcase visitors={visitors} />
    </>
  );
}
