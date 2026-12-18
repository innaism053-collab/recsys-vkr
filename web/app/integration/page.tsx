import { headers } from "next/headers";
export default async function Integration() {
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  return (
    <>
      <h1>Подключение к интернет-магазину</h1>
      <h2>1. Виджет</h2>
      <p>Вставьте в шаблон страницы блок и скрипт. В карточке товара укажите data-item — виджет покажет похожие товары; без него — персональные рекомендации.</p>
      <pre>{`<div id="recs" data-item="ID_ТОВАРА"></div>\n<script src="${origin}/widget.js" async></script>`}</pre>
      <h2>2. REST API</h2>
      <pre>{`GET  ${origin}/api/recommendations?visitor=123&n=10
GET  ${origin}/api/similar?item=456&n=10
POST ${origin}/api/events   {"visitor":"123","item":"456","type":"view|addtocart|transaction"}
GET  ${origin}/api/metrics`}</pre>
    </>
  );
}
