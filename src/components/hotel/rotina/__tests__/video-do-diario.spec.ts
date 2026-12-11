import { describe, expect, it } from 'vitest'

import { apiAceitaVideo } from '@/service/parceiro/hotel-video-service'

import { conferirVideo, duracaoLegivel, ehVideo, temVideoPreparando } from '../video-do-diario'

const MB = 1024 * 1024

describe('o vídeo escolhido no diário (spec B4)', () => {
  it('reconhece o vídeo pelo tipo ou, sem tipo, pela extensão (o MOV no Windows)', () => {
    expect(ehVideo({ name: 'passeio.mp4', type: 'video/mp4' })).toBe(true)
    expect(ehVideo({ name: 'IMG_0001.MOV', type: '' })).toBe(true)
    expect(ehVideo({ name: 'foto.jpg', type: 'image/jpeg' })).toBe(false)
  })

  it('aceita MP4, MOV e WebM até 100 MB e 60 segundos', () => {
    expect(conferirVideo({ name: 'a.mp4', type: 'video/mp4', size: 20 * MB }, 20)).toBeNull()
    expect(conferirVideo({ name: 'a.mov', type: 'video/quicktime', size: 99 * MB }, 60)).toBeNull()
    expect(conferirVideo({ name: 'a.webm', type: 'video/webm', size: MB }, 60.4)).toBeNull()
  })

  it('diz o motivo de recusar: o tipo, o tamanho ou a duração', () => {
    expect(conferirVideo({ name: 'a.avi', type: 'video/x-msvideo', size: MB }, 10)).toBe('TIPO')
    expect(conferirVideo({ name: 'a.mp4', type: 'video/mp4', size: 101 * MB }, 10)).toBe('TAMANHO')
    expect(conferirVideo({ name: 'a.mp4', type: 'video/mp4', size: MB }, 90)).toBe('DURACAO')
  })

  it('sem conseguir ler a duração (o HEVC no Chrome), deixa o servidor conferir', () => {
    expect(conferirVideo({ name: 'IMG_0001.MOV', type: '', size: 40 * MB }, null)).toBeNull()
  })

  it('escreve a duração como no player', () => {
    expect(duracaoLegivel(5)).toBe('0:05')
    expect(duracaoLegivel(65.4)).toBe('1:05')
    expect(duracaoLegivel(null)).toBe('')
  })
})

describe('a lista do diário com o vídeo', () => {
  it('só oferece o vídeo quando a API manda o campo, mesmo nulo', () => {
    expect(apiAceitaVideo([{ id: '1' }])).toBe(false)
    expect(apiAceitaVideo([{ id: '1', video: null }])).toBe(true)
    expect(apiAceitaVideo([])).toBe(false)
  })

  it('volta a ler enquanto algum vídeo está sendo preparado', () => {
    const pronto = { status: 'PRONTO', duracaoSeg: 5, semSom: false, motivoDaFalha: null } as const
    expect(temVideoPreparando([{ video: null }, { video: pronto }])).toBe(false)
    expect(temVideoPreparando([{ video: { ...pronto, status: 'PROCESSANDO' } }])).toBe(true)
  })
})
