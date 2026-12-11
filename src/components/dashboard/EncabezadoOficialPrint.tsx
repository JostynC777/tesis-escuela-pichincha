import React from "react";

export function EncabezadoOficialPrint() {
  return (
    <table
      style={{
        width: "100%",
        borderCollapse: "collapse",
        fontFamily: '"Times New Roman", Georgia, serif',
        color: "#000000",
        backgroundColor: "#ffffff",
      }}
    >
      <tbody>
        <tr>
          <td
            style={{
              width: "18%",
              border: "1px solid #000000",
              padding: "6px 8px",
              textAlign: "center",
              verticalAlign: "middle",
            }}
          >
            <img
              src="/logos/escudo-pichincha.png"
              alt='Escudo Unidad Educativa "Pichincha"'
              style={{
                width: "60px",
                height: "60px",
                objectFit: "contain",
                margin: "0 auto",
                display: "block",
              }}
            />
          </td>
          <td
            style={{
              border: "1px solid #000000",
              padding: "6px 10px",
              textAlign: "center",
              verticalAlign: "middle",
            }}
          >
            <p
              style={{
                fontWeight: 700,
                textTransform: "uppercase",
                fontSize: "12px",
                letterSpacing: "0.02em",
                margin: 0,
              }}
            >
              UNIDAD EDUCATIVA &ldquo;PICHINCHA&rdquo;
            </p>
            <p
              style={{
                fontWeight: 600,
                fontSize: "10px",
                margin: "2px 0 0 0",
              }}
            >
              ZONA: 9 &nbsp;&nbsp; DISTRITO 17D06 &nbsp;&nbsp; AMIE: 17H01836
            </p>
            <p
              style={{
                fontSize: "9.5px",
                margin: "2px 0 0 0",
              }}
            >
              CORREO: 17h01836@gmail.com / Pichinchalloa@yahoo.es &nbsp;&nbsp; TELÉFONO: 3816134
            </p>
            <p
              style={{
                fontStyle: "italic",
                fontSize: "10px",
                margin: "3px 0 0 0",
              }}
            >
              &ldquo;Enseñar y aprender con amor, para transformar la educación&rdquo;
            </p>
          </td>
          <td
            style={{
              width: "22%",
              border: "1px solid #000000",
              padding: "6px 8px",
              textAlign: "center",
              verticalAlign: "middle",
            }}
          >
            <img
              src="/logos/logo-mineduc.png"
              alt="El Nuevo Ecuador / Ministerio de Educación, Deporte y Cultura"
              style={{
                width: "108px",
                height: "58px",
                objectFit: "contain",
                margin: "0 auto",
                display: "block",
              }}
            />
          </td>
        </tr>
      </tbody>
    </table>
  );
}
