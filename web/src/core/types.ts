import type { ComponentType } from 'react';

export interface TabManifest {
  /** Глобально уникальный id таба (используется как ключ роутинга). */
  id: string;
  title: string;
  /** Эмодзи-иконка таба. */
  icon: string;
  /** Порядок в таббаре: Главная (ядро) — 0, дальше с шагом 10. */
  order: number;
  component: ComponentType;
}

export interface ModuleManifest {
  id: string;
  title: string;
  tabs: TabManifest[];
}
