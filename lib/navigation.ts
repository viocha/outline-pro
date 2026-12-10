import type { Settings } from './types';

export function getScrollPositionRatio(position: Settings['scrollPosition']): number {
  return { top: 0, fifth: 0.2, quarter: 0.25, center: 0.5 }[position];
}

/** 获取页面当前阅读位置；供侧栏轮询和悬浮面板共用。 */
export function getActiveHeadingIndex(viewportRatio: number): number {
  const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6')).filter(
    (node): node is HTMLElement => node instanceof HTMLElement &&
      node.innerText.trim().replaceAll('\n', ' ').length > 0,
  );
  if (headings.length === 0) return -1;

  const pageWindow = window as Window & {
    __outlineProSelectedHeading?: {
      index: number;
      element: HTMLElement;
      scrollPosition: {
        windowY: number;
        targets: Array<{ element: HTMLElement; top: number }>;
      };
    };
  };

  function captureScrollPosition(element: HTMLElement) {
    const targets: Array<{ element: HTMLElement; top: number }> = [];
    const documentScroller = document.scrollingElement as HTMLElement | null;
    if (documentScroller) targets.push({ element: documentScroller, top: documentScroller.scrollTop });

    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const overflowY = getComputedStyle(parent).overflowY;
      if (!/(auto|scroll|hidden|overlay)/.test(overflowY)) continue;
      if (parent.scrollHeight <= parent.clientHeight + 1 || parent === documentScroller) continue;
      targets.push({ element: parent, top: parent.scrollTop });
    }

    return { windowY: window.scrollY, targets };
  }

  const selected = pageWindow.__outlineProSelectedHeading;
  if (selected && headings[selected.index] === selected.element) {
    const current = captureScrollPosition(selected.element);
    const previous = selected.scrollPosition;
    const unchanged = Math.abs(current.windowY - previous.windowY) < 1 &&
      current.targets.length === previous.targets.length &&
      current.targets.every((item, index) =>
        item.element === previous.targets[index]?.element &&
        Math.abs(item.top - (previous.targets[index]?.top ?? Number.NaN)) < 1,
      );
    if (unchanged) return selected.index;
  }
  if (selected) delete pageWindow.__outlineProSelectedHeading;

  let scrollContainer: HTMLElement | null = null;
  for (let parent = headings[0]!.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
    const overflowY = getComputedStyle(parent).overflowY;
    if (/(auto|scroll|overlay)/.test(overflowY) && parent.scrollHeight > parent.clientHeight + 1) {
      scrollContainer = parent;
      break;
    }
  }

  // 高亮判定线与目录跳转位置保持一致，并为标题边界留出 12px 容差。
  const viewportTop = scrollContainer
    ? scrollContainer.getBoundingClientRect().top + scrollContainer.clientTop
    : 0;
  const viewportHeight = scrollContainer?.clientHeight ?? window.innerHeight;
  const threshold = viewportTop + viewportHeight * viewportRatio + 12;
  let active = 0;
  for (let index = 0; index < headings.length; index++) {
    if (headings[index]!.getBoundingClientRect().top > threshold) break;
    active = index;
  }
  return active;
}

/** 此函数同时用于内容脚本和 executeScript 注入，不能引用外部运行时变量。 */
export function jumpToHeading(index: number, viewportRatio: number) {
  const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6')).filter(
    (node): node is HTMLElement => node instanceof HTMLElement &&
      node.innerText.trim().replaceAll('\n', ' ').length > 0,
  );
  const heading = headings[index];
  if (!heading) return;

  heading.scrollIntoView({
    behavior: 'instant',
    block: viewportRatio === 0 ? 'start' : 'center',
    inline: 'nearest',
  });

  if (viewportRatio !== 0 && viewportRatio !== 0.5) {
    // 依次调整内层滚动容器和页面，使标题中心位于各自可视区域的指定比例处。
    for (let parent = heading.parentElement; parent; parent = parent.parentElement) {
      if (parent === document.scrollingElement || parent === document.body) continue;
      if (!/(auto|scroll|hidden|overlay)/.test(getComputedStyle(parent).overflowY)) continue;
      if (parent.scrollHeight <= parent.clientHeight) continue;
      const rect = heading.getBoundingClientRect();
      const top = parent.getBoundingClientRect().top + parent.clientTop;
      parent.scrollBy({
        top: rect.top + rect.height / 2 - top - parent.clientHeight * viewportRatio,
        behavior: 'instant',
      });
    }
    const rect = heading.getBoundingClientRect();
    window.scrollBy({ top: rect.top + rect.height / 2 - innerHeight * viewportRatio, behavior: 'instant' });
  }

  const pageWindow = window as Window & {
    __outlineProSelectedHeading?: {
      index: number;
      element: HTMLElement;
      scrollPosition: {
        windowY: number;
        targets: Array<{ element: HTMLElement; top: number }>;
      };
    };
  };

  function captureScrollPosition(element: HTMLElement) {
    const targets: Array<{ element: HTMLElement; top: number }> = [];
    const documentScroller = document.scrollingElement as HTMLElement | null;
    if (documentScroller) targets.push({ element: documentScroller, top: documentScroller.scrollTop });

    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const overflowY = getComputedStyle(parent).overflowY;
      if (!/(auto|scroll|hidden|overlay)/.test(overflowY)) continue;
      if (parent.scrollHeight <= parent.clientHeight + 1 || parent === documentScroller) continue;
      targets.push({ element: parent, top: parent.scrollTop });
    }

    return { windowY: window.scrollY, targets };
  }

  // 记录本次点击及其滚动位置；未继续滚动时保持点击项高亮，包括页面底部无法顶齐的最后一项。
  pageWindow.__outlineProSelectedHeading = {
    index,
    element: heading,
    scrollPosition: captureScrollPosition(heading),
  };
}
