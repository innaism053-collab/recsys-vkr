import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Рекомендательная система для интернет-магазина",
  description: "Демонстрация ВКР: персональные рекомендации на данных RetailRocket",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <header><div className="wrap"><nav>
          <a className="logo" href="/">RecShop</a>
          <a href="/">Витрина</a>
          <a href="/admin">Модели и метрики</a>
          <a href="/integration">Подключение</a>
        </nav></div></header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
