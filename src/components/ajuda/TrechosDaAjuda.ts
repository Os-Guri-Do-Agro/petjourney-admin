/**
 * Os trechos de um bloco do artigo de ajuda (guia 1.2, PJ-4QWZV3): cada `texto` vira **texto**,
 * nunca HTML (um `<b>` colado no CMS aparece com as tags). As marcas se somam: `negrito` vira
 * `<strong>`, `italico` vira `<em>` e `codigo` vira `<code>`.
 *
 * O link diz o que fazer pelo `tipo`:
 * - `externo` (só `https`): nova aba, com `rel="noopener noreferrer"`;
 * - `portal` (caminho do portal, `/clinica/agenda`): navega no portal;
 * - `ajuda` (o `slug` de outro artigo): avisa quem desenhou (`abrirArtigo`), que abre o outro
 *   artigo no mesmo lugar (no painel, no painel; na página, na página).
 *
 * Link fora dessas regras (um `http`, um caminho que não começa com `/`) vira texto comum.
 */
import { defineComponent, h, type PropType, type VNodeChild } from 'vue'
import { RouterLink } from 'vue-router'

import type { TrechoDaAjuda } from '@/service/parceiro/ajuda-service'

export function linkExternoValido(url: string | undefined): url is string {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url)
}

export function caminhoDoPortalValido(caminho: string | undefined): caminho is string {
  return typeof caminho === 'string' && /^\/(?!\/)[^\s]*$/.test(caminho)
}

export default defineComponent({
  name: 'TrechosDaAjuda',
  props: {
    trechos: { type: Array as PropType<TrechoDaAjuda[]>, default: () => [] },
  },
  emits: {
    abrirArtigo: (slug: string) => typeof slug === 'string',
  },
  setup(props, { emit }) {
    function marcado(trecho: TrechoDaAjuda): VNodeChild {
      let no: VNodeChild = trecho.texto
      if (trecho.codigo) no = h('code', { class: 'ajuda-trecho__codigo' }, [no])
      if (trecho.italico) no = h('em', [no])
      if (trecho.negrito) no = h('strong', [no])
      return no
    }

    function comLink(trecho: TrechoDaAjuda, no: VNodeChild): VNodeChild {
      const link = trecho.link
      if (!link) return no

      if (link.tipo === 'externo' && linkExternoValido(link.url)) {
        return h(
          'a',
          {
            class: 'ajuda-trecho__link',
            href: link.url,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          [
            no,
            h('i', { class: 'ph ph-arrow-square-out ajuda-trecho__fora', 'aria-hidden': 'true' }),
          ],
        )
      }

      if (link.tipo === 'portal' && caminhoDoPortalValido(link.caminho)) {
        return h(
          RouterLink,
          { class: 'ajuda-trecho__link', to: link.caminho },
          { default: () => [no] },
        )
      }

      if (link.tipo === 'ajuda' && link.slug) {
        const slug = link.slug
        return h(
          'a',
          {
            class: 'ajuda-trecho__link',
            href: `/ajuda/${encodeURIComponent(slug)}`,
            onClick: (evento: MouseEvent) => {
              if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return
              evento.preventDefault()
              emit('abrirArtigo', slug)
            },
          },
          [no],
        )
      }

      return no
    }

    return () => props.trechos.map((trecho) => comLink(trecho, marcado(trecho)))
  },
})
