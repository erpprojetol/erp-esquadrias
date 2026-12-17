import { describe, expect, it } from 'vitest';
import { lerOFX, valorOFX } from '../src/worker/lib/ofx';

const SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
CHARSET:1252

<OFX>
<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20261215</SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>001<BRANCHID>1234-5<ACCTID>56789-0<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261201<DTEND>20261215
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261205120000[-3:BRT]<TRNAMT>24287.67<FITID>202612050001<MEMO>PIX RECEBIDO CONSTRUTORA HORIZONTE
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210<TRNAMT>-1.860,00<FITID>202612100002<CHECKNUM>3321<MEMO>PAGTO BOLETO FERRAGENS &amp; CIA
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261212<TRNAMT>-14,90<MEMO>TARIFA PACOTE
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261212<TRNAMT>-14,90<MEMO>TARIFA PACOTE
</BANKTRANLIST><LEDGERBAL><BALAMT>1000.00<DTASOF>20261215</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const XML = `<?xml version="1.0"?><?OFX OFXHEADER="200" VERSION="211"?>
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>748</BANKID><ACCTID>998877</ACCTID></BANKACCTFROM>
<BANKTRANLIST><DTSTART>20261101</DTSTART><DTEND>20261130</DTEND>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261125</DTPOSTED><TRNAMT>100.50</TRNAMT><FITID>A1</FITID><NAME>JOAO</NAME><MEMO>TED</MEMO></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe('leitor de OFX', () => {
  it('lê SGML sem tags de fechamento (padrão dos bancos brasileiros)', () => {
    const e = lerOFX(SGML);
    expect(e.banco).toBe('001');
    expect(e.conta).toBe('56789-0');
    expect(e.inicio).toBe('2026-12-01');
    expect(e.transacoes).toHaveLength(4);
    expect(e.transacoes[0]).toMatchObject({ fitid: '202612050001', data: '2026-12-05', valor_centavos: 2428767 });
    expect(e.transacoes[1]).toMatchObject({ valor_centavos: -186000, documento: '3321', descricao: 'PAGTO BOLETO FERRAGENS & CIA' });
  });
  it('gera identificador estável para transações sem FITID, mesmo repetidas', () => {
    const [, , a, b] = lerOFX(SGML).transacoes;
    expect(a.fitid).not.toBe(b.fitid);
    expect(lerOFX(SGML).transacoes[2].fitid).toBe(a.fitid);
  });
  it('lê OFX 2 em XML', () => {
    const e = lerOFX(XML);
    expect(e.banco).toBe('748');
    expect(e.transacoes).toEqual([{ fitid: 'A1', data: '2026-11-25', valor_centavos: 10050, descricao: 'JOAO · TED', documento: null }]);
  });
  it('entende valores com vírgula e ponto', () => {
    expect(valorOFX('1.234,56')).toBe(123456);
    expect(valorOFX('-1234.5')).toBe(-123450);
    expect(valorOFX('1,234.56')).toBe(123456);
  });
  it('recusa arquivo que não é OFX', () => {
    expect(() => lerOFX('data,valor\n2026-01-01,10')).toThrow();
  });
});
