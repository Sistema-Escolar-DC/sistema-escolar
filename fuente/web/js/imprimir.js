// Imprime un informe (modelo de exportar.js) sin salir de la pantalla en que se está.
import { htmlInforme } from './exportar.js';

export function imprimirInforme(modelo) {
  let area = document.getElementById('printArea');
  if (!area) { area = document.createElement('div'); area.id = 'printArea'; document.body.appendChild(area); }
  area.innerHTML = htmlInforme(modelo);
  document.body.classList.add('imprimiendo');
  const fin = () => { document.body.classList.remove('imprimiendo'); area.innerHTML = ''; window.removeEventListener('afterprint', fin); };
  window.addEventListener('afterprint', fin);
  window.print();
}
