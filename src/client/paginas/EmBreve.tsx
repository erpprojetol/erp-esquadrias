export function EmBreve({ titulo, etapa }: { titulo: string; etapa?: number }) {
  return (
    <>
      <h1>{titulo}</h1>
      <div className="cartao vazio">
        {etapa ? `Este módulo será construído na etapa ${etapa}.` : 'O endereço acessado não existe.'}
      </div>
    </>
  );
}
