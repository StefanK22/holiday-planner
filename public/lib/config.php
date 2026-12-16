<?php
if (!defined('HOLIDAY_APP')) {
    exit;
}

const HOLIDAY_CONFIG = [
    'days' => [
        ['id' => '2026-12-30', 'weekday' => 'Quarta-feira', 'dateLabel' => '30 de dezembro', 'num' => '30', 'mon' => 'dez', 'short' => 'Qua, 30 dez', 'tag' => ''],
        ['id' => '2026-12-31', 'weekday' => 'Quinta-feira', 'dateLabel' => '31 de dezembro', 'num' => '31', 'mon' => 'dez', 'short' => 'Qui, 31 dez', 'tag' => 'Véspera de Ano Novo'],
        ['id' => '2027-01-01', 'weekday' => 'Sexta-feira', 'dateLabel' => '1 de janeiro', 'num' => '1', 'mon' => 'jan', 'short' => 'Sex, 1 jan', 'tag' => 'Ano Novo'],
        ['id' => '2027-01-02', 'weekday' => 'Sábado', 'dateLabel' => '2 de janeiro', 'num' => '2', 'mon' => 'jan', 'short' => 'Sáb, 2 jan', 'tag' => ''],
        ['id' => '2027-01-03', 'weekday' => 'Domingo', 'dateLabel' => '3 de janeiro', 'num' => '3', 'mon' => 'jan', 'short' => 'Dom, 3 jan', 'tag' => ''],
    ],
    'categories' => [
        ['id' => 'atracao', 'label' => 'Atração', 'emoji' => '📸', 'color' => '#c25a3c'],
        ['id' => 'museu', 'label' => 'Museu', 'emoji' => '🏛️', 'color' => '#8b5e46'],
        ['id' => 'restaurante', 'label' => 'Restaurante', 'emoji' => '🍽️', 'color' => '#b5462f'],
        ['id' => 'cafe', 'label' => 'Café', 'emoji' => '☕', 'color' => '#a9743a'],
        ['id' => 'bar', 'label' => 'Bar', 'emoji' => '🍻', 'color' => '#b3802c'],
        ['id' => 'padaria', 'label' => 'Padaria', 'emoji' => '🥐', 'color' => '#c98a3c'],
        ['id' => 'parque', 'label' => 'Parque', 'emoji' => '🌳', 'color' => '#4f7a52'],
        ['id' => 'miradouro', 'label' => 'Miradouro', 'emoji' => '🌅', 'color' => '#c47a3d'],
        ['id' => 'compras', 'label' => 'Compras', 'emoji' => '🛍️', 'color' => '#9b5b7a'],
        ['id' => 'mercado', 'label' => 'Mercado', 'emoji' => '🧺', 'color' => '#7d8b3f'],
        ['id' => 'atividade', 'label' => 'Atividade', 'emoji' => '⛸️', 'color' => '#3f7d8c'],
        ['id' => 'atividade_extra', 'label' => 'Atividade 👀👀', 'emoji' => '❤️', 'color' => '#b3445c'],
        ['id' => 'alojamento', 'label' => 'Alojamento', 'emoji' => '🛏️', 'color' => '#6b6f8c'],
        ['id' => 'outro', 'label' => 'Outro', 'emoji' => '📍', 'color' => '#7a7468'],
    ],
    'map' => [
        'center' => [55.6761, 12.5683],
        'zoom' => 13,
    ],
];

function category_ids(): array
{
    return array_column(HOLIDAY_CONFIG['categories'], 'id');
}

function day_ids(): array
{
    return array_column(HOLIDAY_CONFIG['days'], 'id');
}

function public_config(): array
{
    return [
        'days' => HOLIDAY_CONFIG['days'],
        'categories' => HOLIDAY_CONFIG['categories'],
        'map' => HOLIDAY_CONFIG['map'],
    ];
}
