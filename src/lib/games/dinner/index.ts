import { debug, mountMuteButton } from '@/lib/kit';
import { startBanquet } from './banquet';
import { decode } from './core';
import { startStreet } from './street';

export function start() {
  const top = document.querySelector<HTMLElement>('#street')!;
  const why = document.querySelector<HTMLElement>('#why')!;
  mountMuteButton(top.querySelector<HTMLButtonElement>('[data-mute]')!);

  // 答案蓋在鐵門後面：全部吃到會自己拉開，忍不住的人點一下也行
  const reveal = () => why.classList.remove('closed');
  why.querySelector('button')!.addEventListener('click', reveal);

  const street = startStreet(top, reveal);
  const banquet = startBanquet(document.querySelector<HTMLElement>('#banquet')!, (table) => {
    street.seat(table, 'banquet');
    top.scrollIntoView();
    top.querySelector<HTMLButtonElement>('[data-go]')!.focus({ preventScroll: true });
  });

  const sent = decode(new URLSearchParams(location.search).get('t'));
  if (sent) {
    street.seat(sent, 'link');
    banquet.sit(sent);
  } else {
    // 停一下讓人看清楚四塊招牌，再自己走給他看
    setTimeout(street.demo, 1400);
  }
  debug({ street, banquet });
}
