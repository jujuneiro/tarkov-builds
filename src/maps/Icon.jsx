import { root } from './model.js';

export default function Icon({style, name}) {
  return <svg className={'atlas-icon atlas-'+style} width="24" height="24" aria-hidden="true" viewBox="0 0 24 24">
    <use href={root+'icons.svg#tl-'+style+'-'+name}/>
  </svg>;
}
