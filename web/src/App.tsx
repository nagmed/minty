import { Suspense, useState } from 'react';
import { tabs } from './core/registry';

export default function App() {
  const [activeId, setActiveId] = useState(tabs[0]?.id);
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];
  const Screen = active.component;

  return (
    <div className="flex h-dvh flex-col bg-bg text-text">
      <main className="flex-1 overflow-y-auto px-3.5 pb-24 pt-4">
        <Suspense fallback={<div className="pt-10 text-center text-sm text-hint">Загрузка…</div>}>
          <Screen />
        </Suspense>
      </main>

      <button
        type="button"
        title="Добавить"
        onClick={() => window.dispatchEvent(new CustomEvent('minty:fab'))}
        className="fixed bottom-20 right-4 z-10 flex h-[54px] w-[54px] items-center justify-center rounded-full bg-accent text-[28px] font-light leading-none text-accent-text shadow-lg shadow-accent/40"
      >
        +
      </button>

      <nav className="flex h-16 border-t border-sep bg-card">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveId(tab.id)}
            className={`flex flex-1 flex-col items-center justify-center gap-0.5 text-[9px] font-semibold ${
              tab.id === active.id ? 'text-accent' : 'text-hint'
            }`}
          >
            <span className="text-[19px]">{tab.icon}</span>
            {tab.title}
          </button>
        ))}
      </nav>
    </div>
  );
}
