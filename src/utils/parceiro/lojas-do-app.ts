/**
 * O app PetJourney nas lojas (PJ-O5ZOSN): o pé do menu da conta avisa que o portal também existe no
 * celular. Os mesmos endereços do site (`STORE_URLS` e `PETJOURNEY_PERFIS_OFICIAIS` no
 * petjourney-web): um app só, para o responsável e para quem atende.
 */
export const NOME_DO_APP = 'PetJourney'

export const LOJAS_DO_APP = [
  {
    id: 'appStore',
    nome: 'App Store',
    icone: 'ph ph-apple-logo',
    url: 'https://apps.apple.com/us/app/petjourney/id6762289622',
  },
  {
    id: 'googlePlay',
    nome: 'Google Play',
    icone: 'ph ph-google-play-logo',
    url: 'https://play.google.com/store/apps/details?id=com.petjourney.app',
  },
] as const
