import { createHmac } from 'node:crypto';

const API = process.env.API_URL ?? 'http://localhost:3001';
const PASSWORD = process.env.SEED_PASSWORD;

if (!PASSWORD) {
    console.error(
    'Define SEED_PASSWORD con la contraseña de las cuentas de prueba.',
    );
    process.exit(1);
}

if (!/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(API)) {
    console.error(
    'Este script solo se ejecuta contra un backend local.',
    );
    process.exit(1);
}


function oldSecretToken(userId) {
    const encode = (data) =>
    Buffer.from(JSON.stringify(data)).toString('base64url');

    const now = Math.floor(Date.now() / 1000);

    const content = `${encode({
    alg: 'HS256',
    typ: 'JWT',
    })}.${encode({
    sub: userId,
    iat: now,
    exp: now + 3600,
    })}`;

    return `${content}.${createHmac('sha256', 'uhome-secret-key')
    .update(content)
    .digest('base64url')}`;
}

let failed = 0;
let passed = 0;

function check(name, condition, detail = '') {
    if (condition) {
    passed += 1;
    console.log(`OK ${name}`);
    } else {
    failed += 1;
    console.log(`FALLA ${name} ${JSON.stringify(detail)}`);
    }
}

async function call(method, path, { token, body } = {}) {
    const response = await fetch(`${API}${path}`, {
    method,
    headers: {
        ...(body === undefined
        ? {}
        : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    });

    const text = await response.text();

    return {
    status: response.status,
    data: text ? JSON.parse(text) : null,
    };
}

async function login(email, password = PASSWORD) {
    const { data } = await call('POST', '/auth/login', {
    body: { email, password },
    });

    return {
    token: data.access_token,
    user: data.user,
    };
}

async function expectStatus(name, expected, method, path, options) {
    const result = await call(method, path, options);

    check(
    `${name} -> ${expected}`,
    result.status === expected,
    result,
    );

    return result.data;
}

const admin = await login('admin@uhome.com');
const carlos = await login('carlos.mendoza@uhome.com');
const laura = await login('laura.gomez@uhome.com');
const ana = await login('ana.torres@uhome.com');

check(
    'login de las 4 cuentas',
    [admin, carlos, laura, ana].every((s) => s.token),
);

check(
    'login ignora mayúsculas',
    Boolean((await login('ANA.Torres@uhome.com')).token),
);

await expectStatus(
    'login incorrecto',
    401,
    'POST',
    '/auth/login',
    {
    body: {
        email: 'ana.torres@uhome.com',
        password: 'mala-clave',
    },
    },
);

await expectStatus(
    'login de cuenta desactivada',
    403,
    'POST',
    '/auth/login',
    {
    body: {
        email: 'sofia.vargas@uhome.com',
        password: PASSWORD,
    },
    },
);


const email = `prueba.${Date.now()}@example.com`;

const created = await expectStatus(
    'registro',
    201,
    'POST',
    '/users',
    {
    body: {
        id: admin.user.id,
        roleId: 3,
        isActive: false,
        email,
        password: 'clave123',
        fullName: 'Prueba',
        username: 'prueba',
    },
    },
);

check(
    'registro siempre crea un student nuevo',
    created.role?.name === 'student' &&
    created.id !== admin.user.id &&
    created.isActive === true,
    created,
);

check(
    'respuesta sin datos privados',
    !('password' in created) &&
    !('passwordResetTokenHash' in created) &&
    !('passwordResetExpiresAt' in created),
    Object.keys(created),
);

await expectStatus(
    'correo repetido',
    409,
    'POST',
    '/users',
    {
    body: {
        email,
        password: 'clave123',
        fullName: 'Prueba',
        username: 'prueba',
    },
    },
);

await expectStatus(
    'correo inválido',
    400,
    'POST',
    '/users',
    {
    body: {
        email: 'malo',
        password: 'clave123',
        fullName: 'Prueba',
        username: 'prueba',
    },
    },
);

const escalated = await expectStatus(
    'student edita su cuenta',
    200,
    'PATCH',
    `/users/${ana.user.id}`,
    {
    token: ana.token,
    body: {
        roleId: 3,
        isActive: false,
        fullName: 'Ana Torres',
    },
    },
);

check(
    'student no puede cambiar su rol',
    escalated.role?.name === 'student' &&
    escalated.isActive === true,
    escalated,
);

await expectStatus(
    'student no lista usuarios',
    403,
    'GET',
    '/users',
    {
    token: ana.token,
    },
);

await expectStatus(
    'token con el secreto antiguo',
    401,
    'GET',
    '/users',
    {
    token: oldSecretToken(admin.user.id),
    },
);

await expectStatus(
    'usuarios sin token',
    401,
    'GET',
    '/users',
);

await expectStatus(
    'admin no cambia su rol',
    400,
    'PATCH',
    `/users/${admin.user.id}/role`,
    {
    token: admin.token,
    body: {
        roleId: 1,
    },
    },
);

await expectStatus(
    'admin no se desactiva',
    400,
    'PATCH',
    `/users/${admin.user.id}/deactivate`,
    {
    token: admin.token,
    },
);

const roles = await expectStatus(
    'roles',
    200,
    'GET',
    '/roles',
    {
    token: admin.token,
    },
);

const landlordRole = roles.find(
    (role) => role.name === 'landlord',
);

await expectStatus(
    'rol sin roleId',
    400,
    'PATCH',
    `/users/${created.id}/role`,
    {
    token: admin.token,
    body: {},
    },
);

const promoted = await expectStatus(
    'admin asigna landlord',
    200,
    'PATCH',
    `/users/${created.id}/role`,
    {
    token: admin.token,
    body: {
        roleId: landlordRole.id,
    },
    },
);

check(
    'rol actualizado',
    promoted.role?.name === 'landlord',
    promoted,
);

await expectStatus(
    'admin desactiva',
    200,
    'PATCH',
    `/users/${created.id}/deactivate`,
    {
    token: admin.token,
    },
);

await expectStatus(
    'admin activa',
    200,
    'PATCH',
    `/users/${created.id}/activate`,
    {
    token: admin.token,
    },
);


const all = await expectStatus(
    'propiedades públicas',
    200,
    'GET',
    '/properties',
);

check(
    'no se expone el dueño completo',
    all.every(
    (item) => 'ownerId' in item && !('owner' in item),
    ),
    all[0],
);

const mine = await expectStatus(
    'mis propiedades',
    200,
    'GET',
    '/properties/mine',
    {
    token: carlos.token,
    },
);

check(
    'Carlos solo ve las suyas',
    mine.length > 0 &&
    mine.every((item) => item.ownerId === carlos.user.id),
    mine.map((item) => item.id),
);

await expectStatus(
    'mine sin token',
    401,
    'GET',
    '/properties/mine',
);

await expectStatus(
    'mine como student',
    403,
    'GET',
    '/properties/mine',
    {
    token: ana.token,
    },
);

const types = await expectStatus(
    'tipos',
    200,
    'GET',
    '/property-types',
);

const base = {
    name: 'Casa de prueba',
    description: 'Descripción',
    address: 'Calle 1 # 2-3',
    price: 700000,
    propertyTypeId: types[0].id,
    distanceToCampus: 300,
    characteristics: ['Patio', 'Garaje'],
};

const house = await expectStatus(
    'landlord publica',
    201,
    'POST',
    '/properties',
    {
    token: carlos.token,
    body: {
        ...base,
        id: 1,
        ownerId: laura.user.id,
    },
    },
);

check(
    'el dueño sale del token',
    house.ownerId === carlos.user.id &&
    house.id !== 1 &&
    house.available === true,
    house,
);

check(
    'tipos de la respuesta',
    typeof house.price === 'number' &&
    Array.isArray(house.characteristics) &&
    house.latitude === null &&
    house.contractConditions === null &&
    Array.isArray(house.amenities) &&
    house.propertyType.id === types[0].id,
    house,
);

await expectStatus(
        'student no publica',
        403,
        'POST',
        '/properties',
    {
    token: ana.token,
    body: base,
    },
);

await expectStatus(
    'falta un campo',
    400,
    'POST',
    '/properties',
    {
    token: carlos.token,
    body: {
        name: 'x',
    },
    },
);

await expectStatus(
    'precio inválido',
    400,
    'POST',
    '/properties',
    {
    token: carlos.token,
    body: {
        ...base,
        price: '700000',
    },
    },
);

await expectStatus(
    'tipo inexistente',
    404,
    'POST',
    '/properties',
    {
    token: carlos.token,
    body: {
        ...base,
        propertyTypeId: 9999,
    },
    },
);

await expectStatus(
    'otro landlord no edita',
    403,
    'PATCH',
    `/properties/${house.id}`,
    {
    token: laura.token,
    body: {
        available: false,
    },
    },
);

const hidden = await expectStatus(
    'marcar no disponible',
    200,
    'PATCH',
    `/properties/${house.id}`,
    {
    token: carlos.token,
    body: {
        available: false,
    },
    },
);

check(
    'disponibilidad cambiada sin perder datos',
    hidden.available === false &&
    hidden.name === base.name &&
    hidden.ownerId === carlos.user.id,
    hidden,
);

await expectStatus(
    'admin edita cualquiera',
    200,
    'PATCH',
    `/properties/${house.id}`,
    {
    token: admin.token,
    body: {
        available: true,
    },
    },
);

await expectStatus(
    'propiedad inexistente',
    404,
    'PATCH',
    '/properties/99999',
    {
    token: admin.token,
    body: {
        available: true,
    },
    },
);

await expectStatus(
    'otro landlord no cambia amenidades',
    403,
    'PUT',
    `/properties/${house.id}/amenities`,
    {
    token: laura.token,
    body: {
        amenityIds: [1],
    },
    },
);

const amenities = await expectStatus(
    'asignar amenidades',
    200,
    'PUT',
    `/properties/${house.id}/amenities`,
    {
    token: carlos.token,
    body: {
        amenityIds: [1, 2],
    },
    },
);

check(
    'amenidades asignadas',
    amenities.length === 2,
    amenities,
);

const scores = {
    studentDensity: 4,
    nightlife: 3,
    studySpots: 5,
    quietness: 2,
    essentialSpots: 4,
};

await expectStatus(
    'otro landlord no crea vibe',
    403,
    'POST',
    '/vibe-analysis',
    {
    token: laura.token,
    body: {
        ...scores,
        propertyId: house.id,
    },
    },
);

const vibe = await expectStatus(
    'crear vibe',
    201,
    'POST',
    '/vibe-analysis',
    {
    token: carlos.token,
    body: {
        ...scores,
        propertyId: house.id,
    },
    },
);

await expectStatus(
    'vibe repetido',
    409,
    'POST',
    '/vibe-analysis',
    {
    token: carlos.token,
    body: {
        ...scores,
        propertyId: house.id,
    },
    },
);

await expectStatus(
    'otro landlord no edita vibe',
    403,
    'PATCH',
    `/vibe-analysis/${vibe.id}`,
    {
    token: laura.token,
    body: {
        nightlife: 1,
    },
    },
);

const movedVibe = await expectStatus(
    'editar vibe',
    200,
    'PATCH',
    `/vibe-analysis/${vibe.id}`,
    {
    token: carlos.token,
    body: {
        nightlife: 1,
        propertyId: 1,
    },
    },
);

check(
    'vibe no cambia de propiedad',
    movedVibe.nightlife === 1 &&
    movedVibe.propertyId === house.id,
    movedVibe,
);


const review = await expectStatus(
    'crear reseña',
    201,
    'POST',
    '/reviews',
    {
    token: ana.token,
    body: {
        rating: 4,
        comment: ' Buena casa ',
        propertyId: house.id,
    },
    },
);

check(
    'reseña limpia',
    review.comment === 'Buena casa' &&
    review.user.id === ana.user.id &&
    !('password' in review.user),
    review,
);

await expectStatus(
    'reseña repetida',
    409,
    'POST',
    '/reviews',
    {
    token: ana.token,
    body: {
        rating: 5,
        comment: 'Otra',
        propertyId: house.id,
    },
    },
);

const luis = await login('luis.perez@uhome.com');

const parallel = await Promise.all(
    [1, 2, 3, 4].map(() =>
    call('POST', '/reviews', {
        token: luis.token,
        body: {
        rating: 5,
        comment: 'A la vez',
        propertyId: house.id,
        },
    }),
    ),
);

check(
    '4 envíos simultáneos: 1 creada y 3 en conflicto',
    parallel.filter((r) => r.status === 201).length === 1 &&
    parallel.filter((r) => r.status === 409).length === 3,
    parallel.map((r) => r.status),
);

await expectStatus(
    'editar con comentario vacío',
    400,
    'PATCH',
    `/reviews/${review.id}`,
    {
    token: ana.token,
    body: {
        comment: ' ',
    },
    },
);

await expectStatus(
    'reseña vacía',
    400,
    'POST',
    '/reviews',
    {
    token: ana.token,
    body: {
        rating: 5,
        comment: ' ',
        propertyId: house.id,
    },
    },
);

await expectStatus(
    'landlord no reseña',
    403,
    'POST',
    '/reviews',
    {
    token: carlos.token,
    body: {
        rating: 5,
        comment: 'Hola',
        propertyId: house.id,
    },
    },
);

await expectStatus(
    'favorito',
    201,
    'POST',
    '/favorites',
    {
    token: ana.token,
    body: {
        propertyId: house.id,
    },
    },
);

const listed = await expectStatus(
    'reseñas de la propiedad',
    200,
    'GET',
    `/reviews?propertyId=${house.id}`,
);

check(
    'una reseña por usuario',
    listed.length === 2,
    listed,
);

await expectStatus(
    'otro landlord no borra',
    403,
    'DELETE',
    `/properties/${house.id}`,
    {
    token: laura.token,
    },
);

await expectStatus(
    'borrar propiedad con datos asociados',
    200,
    'DELETE',
    `/properties/${house.id}`,
    {
    token: carlos.token,
    },
);

check(
    'reseñas borradas en cascada',
    (
    await call(
        'GET',
        `/reviews?propertyId=${house.id}`,
    )
    ).data.length === 0,
);

check(
    'favoritos borrados en cascada',
    (
    await call(
        'GET',
        `/favorites/user/${ana.user.id}`,
        {
        token: ana.token,
},
    )
    ).data.every((item) => item.propertyId !== house.id),
);

await expectStatus(
    'vibe borrado en cascada',
    404,
    'GET',
    `/vibe-analysis/${vibe.id}`,
);

await expectStatus(
    'borrar usuario sin datos',
    200,
    'DELETE',
    `/users/${created.id}`,
    {
    token: admin.token,
},
);


console.log(`\n${passed} correctas, ${failed} fallidas`);

process.exit(failed ? 1 : 0);