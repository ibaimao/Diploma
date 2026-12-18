import { useResumedPage } from "../tutorial/context";
import { Cat, Check, ChevronDown, ChevronUp, Shirt, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Category, GameView, Item } from "../../shared/game";
import type { useGame } from "./useGame";
import { ProductArt } from "../pet/PetArt";
import "./game.css";

function Paw({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 34"
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
    >
      <ellipse cx="12" cy="7" rx="3.5" ry="5" transform="rotate(-12 12 7)" />
      <ellipse cx="24" cy="7" rx="3.5" ry="5" transform="rotate(12 24 7)" />
      <ellipse cx="5" cy="15" rx="3.3" ry="4.6" transform="rotate(-22 5 15)" />
      <ellipse cx="31" cy="15" rx="3.3" ry="4.6" transform="rotate(22 31 15)" />
      <path d="M7 25C8 21 13 15 18 15C23 15 28 21 29 25C31 33 23 32 18 30C13 32 5 33 7 25Z" />
    </svg>
  );
}

function Coin() {
  return (
    <span aria-hidden="true" className="paw-coin">
      <Paw />
    </span>
  );
}

function Rewards({ quests }: { quests: GameView["quests"] }) {
  return (
    <div
      className="tasks-paper quest-list"
      tabIndex={0}
      role="region"
      aria-label="Задания"
    >
      {(["day", "week"] as const).map((period) => (
        <section key={period} data-guide={"quests-" + period}>
          <h2>{period === "day" ? "Ежедневные" : "Еженедельные"}</h2>
          {quests
            .filter((q) => q.period === period)
            .map((q) => (
              <article
                key={q.id}
                className={q.completed ? "quest is-complete" : "quest"}
              >
                <Paw className="quest-paw" />
                <div className="quest-content">
                  <h3>{q.title}</h3>
                  <div className="quest-progress">
                    <progress
                      value={q.progress}
                      max={q.target}
                      aria-label={q.title}
                    />
                    <span>
                      {q.progress} / {q.target}
                    </span>
                  </div>
                </div>
                <div className="quest-reward">
                  {q.completed ? (
                    <span
                      className="quest-done"
                      aria-label="Выполнено"
                      role="img"
                    >
                      <Check />
                    </span>
                  ) : (
                    <Coin />
                  )}
                  +{q.reward}
                  <span className="sr-only"> монет</span>
                </div>
              </article>
            ))}
        </section>
      ))}
    </div>
  );
}

const categories: Record<Category, string> = {
  coat: "Окрасы питомца",
  hat: "Головные уборы",
  neck: "Ошейники и украшения",
  clothes: "Одежда",
  room: "Предметы комнаты",
};
function CategoryIcon({ category }: { category: Category }) {
  if (category === "coat") return <Cat aria-hidden="true" />;
  if (category === "clothes") return <Shirt aria-hidden="true" />;
  return (
    <svg
      viewBox="0 0 42 42"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {category === "hat" ? (
        <>
          <path d="M6 26C6 6 36 6 36 26M18 11a4 4 0 1 1 6 0M5 25Q21 29 37 25L38 34Q21 39 4 34Z" />
          <path d="M10 30v2m22-2v2" />
        </>
      ) : category === "neck" ? (
        <path d="M3 7Q20 33 39 7M21 20v6M21 28C16 20 7 28 21 37C35 28 26 20 21 28Z" />
      ) : (
        <>
          <ellipse cx="21" cy="14" rx="14" ry="5" />
          <path d="M7 14L3 28C3 34 39 34 39 28L35 14M17 25Q21 29 25 25" />
        </>
      )}
    </svg>
  );
}

type Game = ReturnType<typeof useGame>;
interface TryOn {
  preview: Item | null;
  tryOn: (item: Item | null) => void;
}

function ConfirmPurchase({
  item,
  close,
  buy,
}: {
  item: Item;
  close: () => void;
  buy: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      data-guide="confirmation"
      data-item={item.id}
      className="task-dialog purchase-dialog"
      aria-labelledby="purchase-question"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <h2 id="purchase-question">
        Купить «{item.name}» за {item.price} монет?
      </h2>
      <div className="editor-actions">
        <button
          className="action-pill action-green"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await buy();
            close();
          }}
        >
          Да
        </button>
        <button
          className="action-pill action-blue"
          autoFocus
          disabled={busy}
          onClick={close}
        >
          Нет
        </button>
      </div>
    </dialog>
  );
}

const standardNames: Record<Category, string> = {
  coat: "Стандартный окрас",
  hat: "Без головного убора",
  neck: "Без украшения",
  clothes: "Без одежды",
  room: "Стандартная миска",
};

// An empty slot is always available, even for an account with no purchases.
// Its preview hides only this slot. Saving it uses the regular remove action.
function standardOption(category: Category): Item {
  return {
    category,
    id: "standard:" + category,
    art: "standard",
    name: standardNames[category],
    price: 0,
  };
}
function Shop({
  game,
  view,
  preview,
  tryOn,
}: TryOn & { game: Game; view: GameView }) {
  const [category, setCategory] = useState<Category>(
    useResumedPage()?.category ?? "coat",
  );
  const [purchase, setPurchase] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState<"none" | "down" | "up">("none");
  useEffect(() => {
    const node = grid.current!;
    function measure() {
      const bottom = node.scrollHeight - node.clientHeight;
      setScroll(
        bottom <= 1 ? "none" : node.scrollTop >= bottom - 1 ? "up" : "down",
      );
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener("scroll", measure);
    return () => {
      node.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [category, view.items.length]);
  const standard = standardOption(category);
  const items = [
    standard,
    ...view.items.filter((i) => i.category === category),
  ];
  const equipped = view.equipped[category];
  async function change(action: Parameters<Game["send"]>[0]) {
    setBusy(true);
    if (await game.send(action)) tryOn(null);
    setBusy(false);
  }
  return (
    <div
      className="tasks-paper shop"
      role="region"
      tabIndex={0}
      aria-label="Каталог предметов"
    >
      <div
        role="group"
        aria-label="Категории товаров"
        className="shop-categories"
      >
        {(Object.keys(categories) as Category[]).map((key) => (
          <button
            data-guide={"category-" + key}
            key={key}
            type="button"
            aria-label={categories[key]}
            title={categories[key]}
            aria-pressed={category === key}
            onClick={() => {
              setCategory(key);
              tryOn(null);
            }}
          >
            <CategoryIcon category={key} />
          </button>
        ))}
      </div>
      <div
        data-guide="products"
        className="products"
        ref={grid}
        key={category}
        tabIndex={0}
        role="region"
        aria-label={categories[category]}
      >
        {items.map((item) => {
          const base = item === standard;
          const selected = base ? !equipped : equipped === item.id;
          const owned = base || view.inventory.includes(item.id);
          const trying = preview?.id === item.id;
          return (
            <article
              className={trying ? "product trying" : "product"}
              data-product={item.id}
              data-base={base}
              key={item.id}
              onClick={(event) => {
                if (event.target === event.currentTarget)
                  tryOn(trying ? null : item);
              }}
            >
              <button
                data-guide="try"
                className="product-preview"
                aria-pressed={trying}
                aria-label={"Примерить: " + item.name}
                title={item.name}
                onClick={() => tryOn(trying ? null : item)}
              >
                {base && category !== "coat" && category !== "room" ? (
                  <span className="empty-slot">
                    <CategoryIcon category={category} />
                  </span>
                ) : (
                  <ProductArt item={item} />
                )}
              </button>
              <button
                data-guide={owned ? "equip" : "price"}
                disabled={busy || selected}
                className={"product-action" + (selected ? " selected" : "")}
                aria-label={
                  owned
                    ? (selected ? "Выбрано: " : "Выбрать: ") + item.name
                    : `Купить: ${item.name}, ${item.price} монет`
                }
                onClick={() =>
                  owned
                    ? void change(
                        base
                          ? { type: "remove", category }
                          : { type: "equip", item: item.id },
                      )
                    : setPurchase(item)
                }
              >
                {owned ? (
                  selected ? (
                    "Выбрано"
                  ) : (
                    "Выбрать"
                  )
                ) : (
                  <>
                    <Coin />
                    {item.price}
                  </>
                )}
              </button>
            </article>
          );
        })}
      </div>
      <div className="shop-footer">
        {!preview && scroll !== "none" && (
          <button
            className="shop-scroll"
            aria-label={
              scroll === "down" ? "Показать ещё предметы" : "В начало категории"
            }
            onClick={() => {
              const node = grid.current!;
              node.scrollTo({
                top: scroll === "down" ? node.scrollTop + node.clientHeight : 0,
                behavior: "smooth",
              });
            }}
          >
            {scroll === "down" ? <ChevronDown /> : <ChevronUp />}
          </button>
        )}
        {preview && (
          <button
            data-guide="end-preview"
            className="end-preview"
            onClick={() => tryOn(null)}
            aria-label="Завершить примерку"
          >
            <span>Примерка · {preview.name}</span>
            <X aria-hidden="true" />
          </button>
        )}
      </div>
      {purchase && (
        <ConfirmPurchase
          item={purchase}
          close={() => setPurchase(null)}
          buy={() => change({ type: "buy", item: purchase.id })}
        />
      )}
    </div>
  );
}

export function GamePanel({
  section,
  game,
  preview,
  tryOn,
}: TryOn & { section: "shop" | "rewards"; game: Game }) {
  const { view, error } = game;
  return (
    <section className="tasks-content game" aria-labelledby="game-title">
      <header className="tasks-header">
        <h1 id="game-title">
          <span>
            {section === "shop" ? "Магазин предметов" : "Задания за монетки"}
          </span>
        </h1>
        <div
          data-guide="balance"
          className="coin-balance"
          role="status"
          aria-label="Баланс монет"
        >
          <Coin />
          {view?.balance ?? "…"}
        </div>
      </header>
      <div className="paper-frame game-frame">
        {error && (
          <div role="alert" className="game-error">
            {error}
            <button onClick={game.refresh}>
              {view ? "Обновить" : "Повторить"}
            </button>
          </div>
        )}
        {view ? (
          section === "shop" ? (
            <Shop game={game} view={view} preview={preview} tryOn={tryOn} />
          ) : (
            <Rewards quests={view.quests} />
          )
        ) : (
          !error && <p role="status">Загрузка…</p>
        )}
      </div>
    </section>
  );
}
