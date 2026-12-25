export default function CodeIllustration({ codeKey }) {
  const images = {
    // Brazil
    constituicao:  '/illustrations/constituicao.webp',
    codigoPenal:   '/illustrations/codigoPenal.webp',
    codigoCivil:   '/illustrations/codigoCivil.webp',
    clt:           '/illustrations/clt.webp',
    eca:           '/illustrations/eca.webp',
    cdc:           '/illustrations/cdc.webp',
    // Portugal
    constituicaoPT:      '/illustrations/constituicaoPT.webp',
    codigoPenalPT:       '/illustrations/codigoPenalPT.webp',
    codigoCivilPT:       '/illustrations/codigoCivilPT.webp',
    codigoTrabalho:      '/illustrations/codigoTrabalhoPT.webp',
    codigoProcessoPenal: '/illustrations/codigoProcessoPenal.webp',
    codigoProcessoCivil: '/illustrations/codigoProcessoCivil.webp',
    codigoComercial:     '/illustrations/codigoComercial.webp',
    codigoEstrada:       '/illustrations/codigoEstrada.webp',
    // Spain
    constitucionES:       '/illustrations/constitucionES.webp',
    codigoPenalES:        '/illustrations/codigoPenalES.webp',
    codigoCivilES:        '/illustrations/codigoCivilES.webp',
    estatutoTrabajadores: '/illustrations/estatutoTrabajadores.webp',
    // USA
    usConstitution:        '/illustrations/usConstitution.webp',
    title18Criminal:       '/illustrations/title18Criminal.webp',
    title42CivilRights:    '/illustrations/title42CivilRights.webp',
    title29Labor:          '/illustrations/title29Labor.webp',
    title26Tax:            '/illustrations/title26Tax.webp',
    title15Commerce:       '/illustrations/title15Commerce.webp',
    title8Immigration:     '/illustrations/title8Immigration.webp',
    title20Education:      '/illustrations/title20Education.webp',
    title31Finance:        '/illustrations/title31Finance.webp',
    title49Transportation: '/illustrations/title49Transportation.webp',
  }

  const src = images[codeKey]
  if (!src) return null

  return (
    <div className="w-full overflow-hidden rounded-xl"
      style={{ height: '100px' }}>
      <img
        src={src}
        alt={codeKey}
        className="w-full h-full object-cover"
        style={{ objectPosition: 'center' }}
        onError={e => {
          e.target.style.display = 'none'
        }}
      />
    </div>
  )
}
