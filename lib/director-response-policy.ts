/** Extra deliberation is only for substantive market reports at sensitivity 1-3.
 * Prevents treating a report without a question mark as inherently unworthy of a reply.
 * It does not authorize guaranteed messages, invented facts or repeated boilerplate.
 */
export function shouldReconsiderSilent(
  input:{director:boolean;followUp:boolean;sensitivityLevel:number;message:string;firstDecision:unknown;firstTurns:number}
):boolean{
 if(!input.director||input.followUp||input.sensitivityLevel>3||input.firstTurns!==0)return false;
 if(input.firstDecision!=="silent"&&input.firstDecision!=="reply")return false;
 const message=input.message.trim();
 if(message.length<65||message.length>1500)return false;
 const substantive=/(삼성전자|SK하이닉스|반도체|코스피|코스닥|주가|기업|실적|거래량|수급|시장|증시|금리|환율|공시|배당|매수세|매도세|지지선|저항선|업황|수출|메모리)/.test(message);
 const explanation=/(때문|따라서|다만|반면|중요|변화|가능|판단|확인|영향|전망|흐름|주목|위험|필요|구간)/.test(message);
 return substantive&&explanation;
}
