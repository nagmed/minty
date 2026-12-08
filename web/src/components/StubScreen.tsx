interface StubScreenProps {
  title: string;
  icon: string;
  note: string;
}

export function StubScreen({ title, icon, note }: StubScreenProps) {
  return (
    <div>
      <h1 className="mx-1 mb-3 mt-1 text-[22px] font-extrabold">{title}</h1>
      <div className="rounded-2xl bg-card p-4">
        <div className="mb-2 text-3xl">{icon}</div>
        <p className="text-sm font-semibold">Скоро здесь появится экран</p>
        <p className="mt-1 text-xs text-hint">{note}</p>
      </div>
    </div>
  );
}
