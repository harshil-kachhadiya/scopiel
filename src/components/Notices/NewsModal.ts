import { Modal } from '@/components/Modal/Modal'
import { NEWS } from '@/modules/news'
import { icon } from '@/utils/icons'

let current: Modal | null = null

/** Everything that is new. Also in Settings → Help. */
export function openNews(): void {
  if (current) return
  current = new Modal({
    title: 'What’s new in Startnook', size: 'sm', onClose: () => { current = null },
    content: `<ul class="news-list">${NEWS.items.map(n => `<li>${icon(n.icon, 20)}<div><h4>${n.title}</h4><p>${n.text}</p></div></li>`).join('')}</ul>`,
  })
  current.open()
}
