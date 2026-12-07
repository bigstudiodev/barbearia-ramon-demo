/* Modo de execução do front-end. Padrão: demonstração (dados fictícios só no navegador).
 * Quando servido pelo servidor Node, esta rota é substituída e o modo passa a ser "api" (ver server/http/estaticos.js). */
window.GS = window.GS || {};
GS.MODO = 'demo';
