import { useNavigate } from 'react-router-dom';
import { AppWindow, Layers, Palette, Rows3, Truck, Users } from 'lucide-react';
import { Cadastro, type Campo } from '../../componentes/Cadastro';
import { dinheiro, formatarDocumento, numero, opcoes, ROTULOS } from '../../formato';

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

const camposPessoa: Campo[] = [
  { nome: 'tipo_pessoa', rotulo: 'Tipo', tipo: 'selecao', segmentado: true, obrigatorio: true, opcoes: [{ valor: 'F', rotulo: 'Pessoa física' }, { valor: 'J', rotulo: 'Pessoa jurídica' }], largura: 'inteira' },
  { nome: 'documento', rotulo: 'CPF / CNPJ', largura: 'metade', placeholder: '000.000.000-00 ou 00.000.000/0000-00', ajuda: 'Validado automaticamente (aceita CNPJ alfanumérico)' },
  { nome: 'inscricao_estadual', rotulo: 'Inscrição estadual', largura: 'metade', placeholder: 'Opcional', mostrarSe: (v) => v.tipo_pessoa === 'J' },
  { nome: 'nome', rotulo: 'Nome / Razão social', obrigatorio: true, largura: 'inteira', placeholder: 'Ex.: Maria Souza ou Construtora Horizonte Ltda' },
  { nome: 'nome_fantasia', rotulo: 'Nome fantasia', largura: 'inteira', mostrarSe: (v) => v.tipo_pessoa === 'J' },
  { nome: 'telefone', rotulo: 'Telefone', largura: 'metade', secao: 'Contato', placeholder: '(00) 0000-0000' },
  { nome: 'whatsapp', rotulo: 'WhatsApp', largura: 'metade', secao: 'Contato', placeholder: '(00) 00000-0000' },
  { nome: 'email', rotulo: 'E-mail', tipo: 'email', largura: 'inteira', secao: 'Contato', placeholder: 'nome@empresa.com.br' },
  { nome: 'cep', rotulo: 'CEP', largura: 'terco', secao: 'Endereço', placeholder: '00000-000' },
  { nome: 'logradouro', rotulo: 'Rua / Avenida', secao: 'Endereço', largura: 'terco' },
  { nome: 'numero', rotulo: 'Número', largura: 'terco', secao: 'Endereço' },
  { nome: 'complemento', rotulo: 'Complemento', largura: 'terco', secao: 'Endereço', placeholder: 'Apto, bloco, sala…' },
  { nome: 'bairro', rotulo: 'Bairro', largura: 'terco', secao: 'Endereço' },
  { nome: 'cidade', rotulo: 'Cidade', largura: 'metade', secao: 'Endereço' },
  { nome: 'uf', rotulo: 'UF', tipo: 'selecao', opcoes: UFS.map((u) => ({ valor: u, rotulo: u })), largura: 'terco', secao: 'Endereço' },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira', secao: 'Observações' },
];

const cidade = (r: any) => (r.cidade ? `${r.cidade}${r.uf ? '/' + r.uf : ''}` : '—');

export function Clientes() {
  return (
    <Cadastro
      titulo="Clientes"
      singular="cliente"
      endpoint="/cadastros/clientes"
      icone={Users}
      padrao={{ tipo_pessoa: 'F' }}
      campos={camposPessoa}
      colunas={[
        { rotulo: 'Nome', valor: (r) => <><strong>{r.nome}</strong>{r.nome_fantasia && <small className="linha2">{r.nome_fantasia}</small>}</> },
        { rotulo: 'CPF / CNPJ', valor: (r) => formatarDocumento(r.documento) || '—' },
        { rotulo: 'Telefone', valor: (r) => r.whatsapp || r.telefone || '—' },
        { rotulo: 'Cidade', valor: cidade },
      ]}
    />
  );
}

export function Fornecedores() {
  const campos = [...camposPessoa];
  campos.splice(5, 0,
    { nome: 'categoria', rotulo: 'O que fornece', largura: 'metade', placeholder: 'Perfis, vidros, ferragens…' },
    { nome: 'contato', rotulo: 'Pessoa de contato', largura: 'metade' },
  );
  return (
    <Cadastro
      titulo="Fornecedores"
      singular="fornecedor"
      endpoint="/cadastros/fornecedores"
      icone={Truck}
      padrao={{ tipo_pessoa: 'J' }}
      campos={campos}
      colunas={[
        { rotulo: 'Nome', valor: (r) => <><strong>{r.nome}</strong>{r.nome_fantasia && <small className="linha2">{r.nome_fantasia}</small>}</> },
        { rotulo: 'Fornece', valor: (r) => r.categoria || '—' },
        { rotulo: 'CPF / CNPJ', valor: (r) => formatarDocumento(r.documento) || '—' },
        { rotulo: 'Contato', valor: (r) => [r.contato, r.whatsapp || r.telefone].filter(Boolean).join(' · ') || '—' },
      ]}
    />
  );
}

export function Linhas() {
  return (
    <Cadastro
      titulo="Linhas"
      subtitulo="Linhas de produto: Suprema, Gold, linhas de PVC e outras."
      singular="linha"
      endpoint="/cadastros/linhas"
      icone={Rows3}
      padrao={{ material_base: 'aluminio' }}
      campos={[
        { nome: 'nome', rotulo: 'Nome da linha', obrigatorio: true },
        { nome: 'material_base', rotulo: 'Material', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(ROTULOS.material_base) },
        { nome: 'fabricante', rotulo: 'Fabricante / extrusora' },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira' },
      ]}
      colunas={[
        { rotulo: 'Linha', valor: (r) => <strong>{r.nome}</strong> },
        { rotulo: 'Material', valor: (r) => <span className={`etiqueta ${r.material_base}`}>{ROTULOS.material_base[r.material_base as keyof typeof ROTULOS.material_base]}</span> },
        { rotulo: 'Fabricante', valor: (r) => r.fabricante || '—' },
      ]}
    />
  );
}

export function Cores() {
  return (
    <Cadastro
      titulo="Cores e acabamentos"
      subtitulo="O acréscimo é aplicado sobre o custo dos perfis no orçamento."
      singular="cor"
      endpoint="/cadastros/cores"
      icone={Palette}
      padrao={{ tipo: 'pintura', acrescimo_percentual: 0 }}
      campos={[
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Ex.: Preto fosco, Branco, Bronze 1002' },
        { nome: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(ROTULOS.tipo_cor) },
        { nome: 'acrescimo_percentual', rotulo: 'Acréscimo (%)', tipo: 'numero', obrigatorio: true },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira' },
      ]}
      colunas={[
        { rotulo: 'Cor', valor: (r) => <strong>{r.nome}</strong> },
        { rotulo: 'Tipo', valor: (r) => ROTULOS.tipo_cor[r.tipo as keyof typeof ROTULOS.tipo_cor] },
        { rotulo: 'Acréscimo', valor: (r) => `${numero(r.acrescimo_percentual)}%`, alinhar: 'direita' },
      ]}
    />
  );
}

const unidade = (u: string) => ROTULOS.unidade[u as keyof typeof ROTULOS.unidade] ?? u;

export function Materiais() {
  return (
    <Cadastro
      titulo="Materiais"
      subtitulo="Perfis, vidros, ferragens, acessórios e serviços, com o custo de compra."
      singular="material"
      endpoint="/cadastros/materiais"
      icone={Layers}
      padrao={{ categoria: 'perfil', material_base: 'aluminio', unidade_compra: 'kg', comprimento_barra_mm: 6000 }}
      filtros={[
        { nome: 'categoria', rotulo: 'Categoria', opcoes: opcoes(ROTULOS.categoria) },
        { nome: 'material_base', rotulo: 'Material', opcoes: opcoes(ROTULOS.material_base) },
      ]}
      campos={[
        { nome: 'codigo', rotulo: 'Código', obrigatorio: true, largura: 'terco' },
        { nome: 'descricao', rotulo: 'Descrição', obrigatorio: true, largura: 'inteira' },
        { nome: 'categoria', rotulo: 'Categoria', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(ROTULOS.categoria), largura: 'terco' },
        { nome: 'material_base', rotulo: 'Material', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(ROTULOS.material_base), largura: 'terco' },
        { nome: 'linha_id', rotulo: 'Linha', tipo: 'selecao', opcoesDe: { endpoint: '/cadastros/linhas', rotulo: (r) => r.nome }, largura: 'terco' },
        { nome: 'unidade_compra', rotulo: 'Unidade de compra', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(ROTULOS.unidade), largura: 'terco', secao: 'Compra e custo' },
        { nome: 'custo_centavos', rotulo: 'Custo por unidade (R$)', tipo: 'dinheiro', obrigatorio: true, largura: 'terco', secao: 'Compra e custo' },
        { nome: 'fornecedor_id', rotulo: 'Fornecedor', tipo: 'selecao', opcoesDe: { endpoint: '/cadastros/fornecedores', rotulo: (r) => r.nome_fantasia || r.nome }, largura: 'terco', secao: 'Compra e custo' },
        { nome: 'codigo_fornecedor', rotulo: 'Código no fornecedor', largura: 'terco', secao: 'Compra e custo' },
        { nome: 'peso_kg_m', rotulo: 'Peso (kg/m)', tipo: 'numero', largura: 'terco', secao: 'Medidas', ajuda: 'Obrigatório para perfil comprado por kg', mostrarSe: (v) => v.categoria === 'perfil' || v.unidade_compra === 'kg' },
        { nome: 'comprimento_barra_mm', rotulo: 'Comprimento da barra (mm)', tipo: 'inteiro', largura: 'terco', secao: 'Medidas', mostrarSe: (v) => v.categoria === 'perfil' || v.unidade_compra === 'barra' },
        { nome: 'espessura_mm', rotulo: 'Espessura (mm)', tipo: 'numero', largura: 'terco', secao: 'Medidas', mostrarSe: (v) => v.categoria === 'vidro' || v.unidade_compra === 'm2' },
        { nome: 'estoque_minimo', rotulo: 'Estoque mínimo', tipo: 'numero', largura: 'terco', secao: 'Medidas', ajuda: 'Na unidade de compra' },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira', secao: 'Observações' },
      ]}
      colunas={[
        { rotulo: 'Código', valor: (r) => <code>{r.codigo}</code> },
        { rotulo: 'Descrição', valor: (r) => <><strong>{r.descricao}</strong>{r.linha_nome && <small className="linha2">Linha {r.linha_nome}</small>}</> },
        { rotulo: 'Categoria', valor: (r) => ROTULOS.categoria[r.categoria as keyof typeof ROTULOS.categoria] },
        { rotulo: 'Material', valor: (r) => <span className={`etiqueta ${r.material_base}`}>{ROTULOS.material_base[r.material_base as keyof typeof ROTULOS.material_base]}</span> },
        { rotulo: 'Custo', valor: (r) => `${dinheiro(r.custo_centavos)} / ${unidade(r.unidade_compra)}`, alinhar: 'direita' },
      ]}
    />
  );
}

export function Tipologias() {
  const navegar = useNavigate();
  return (
    <Cadastro
      titulo="Tipologias"
      subtitulo="Modelos de esquadria. A composição calcula materiais e custo a partir da largura e altura."
      singular="tipologia"
      endpoint="/cadastros/tipologias"
      icone={AppWindow}
      padrao={{ abertura: 'correr', folhas: 2, mao_obra_centavos: 0 }}
      campos={[
        { nome: 'codigo', rotulo: 'Código', obrigatorio: true, largura: 'terco' },
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true, largura: 'inteira', placeholder: 'Ex.: Janela de correr 2 folhas' },
        { nome: 'linha_id', rotulo: 'Linha', tipo: 'selecao', opcoesDe: { endpoint: '/cadastros/linhas', rotulo: (r) => r.nome }, largura: 'terco' },
        { nome: 'abertura', rotulo: 'Abertura', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(ROTULOS.abertura), largura: 'terco' },
        { nome: 'folhas', rotulo: 'Folhas', tipo: 'inteiro', obrigatorio: true, largura: 'terco' },
        { nome: 'mao_obra_centavos', rotulo: 'Mão de obra por peça (R$)', tipo: 'dinheiro', largura: 'terco' },
        { nome: 'largura_min_mm', rotulo: 'Largura mín. (mm)', tipo: 'inteiro', largura: 'terco', secao: 'Limites de medida' },
        { nome: 'largura_max_mm', rotulo: 'Largura máx. (mm)', tipo: 'inteiro', largura: 'terco', secao: 'Limites de medida' },
        { nome: 'altura_min_mm', rotulo: 'Altura mín. (mm)', tipo: 'inteiro', largura: 'terco', secao: 'Limites de medida' },
        { nome: 'altura_max_mm', rotulo: 'Altura máx. (mm)', tipo: 'inteiro', largura: 'terco', secao: 'Limites de medida' },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira', secao: 'Observações' },
      ]}
      colunas={[
        { rotulo: 'Código', valor: (r) => <code>{r.codigo}</code> },
        { rotulo: 'Tipologia', valor: (r) => <><strong>{r.nome}</strong>{r.linha_nome && <small className="linha2">Linha {r.linha_nome}</small>}</> },
        { rotulo: 'Abertura', valor: (r) => `${ROTULOS.abertura[r.abertura as keyof typeof ROTULOS.abertura]} · ${r.folhas} ${r.folhas === 1 ? 'folha' : 'folhas'}` },
        {
          rotulo: 'Composição',
          valor: (r) => (
            <button
              type="button"
              className="secundario"
              onClick={(e) => {
                e.stopPropagation();
                navegar(`/cadastros/tipologias/${r.id}`);
              }}
            >
              {r.total_itens ? `${r.total_itens} itens` : 'Montar'} →
            </button>
          ),
        },
      ]}
      acoesExtras={(r) => (
        <button type="button" className="secundario" onClick={() => navegar(`/cadastros/tipologias/${r.id}`)}>
          Composição e cálculo →
        </button>
      )}
    />
  );
}
