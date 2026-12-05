<?php
/**
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Tests\Unit\Frontend;

use Formwerk\Forms\Schema;
use Formwerk\Frontend\Prefill;
use PHPUnit\Framework\TestCase;

final class PrefillTest extends TestCase {

	/**
	 * @return array<int, array<string, mixed>>
	 */
	private function fields(): array {
		return Schema::normalize(
			array(
				array(
					'type'    => 'select',
					'label'   => 'Kurs',
					'options' => array( 'A', 'B' ),
					'default' => 'A',
				),
				array(
					'type'    => 'hidden',
					'label'   => 'Quelle',
					'default' => 'website',
				),
				array(
					'type'  => 'email',
					'label' => 'E-Mail',
				),
				array(
					'type'  => 'consent',
					'label' => 'Einverstanden',
				),
				array(
					'type'  => 'heading',
					'label' => 'Titel',
				),
			)
		)['fields'];
	}

	public function test_default_values_are_the_start(): void {
		$this->assertSame(
			array(
				'kurs'   => 'A',
				'quelle' => 'website',
			),
			Prefill::values( $this->fields(), array() )
		);
	}

	public function test_given_values_win_over_defaults(): void {
		$this->assertSame(
			array(
				'kurs'   => 'B',
				'quelle' => 'flyer',
				'e_mail' => 'anna@example.com',
			),
			Prefill::values(
				$this->fields(),
				array(
					'kurs'   => 'B',
					'quelle' => ' flyer ',
					'e_mail' => 'anna@example.com',
				)
			)
		);
	}

	public function test_values_that_do_not_fit_are_ignored(): void {
		$this->assertSame(
			array(
				'kurs'   => 'A',
				'quelle' => 'website',
			),
			Prefill::values(
				$this->fields(),
				array(
					'kurs'          => 'Geheimkurs',
					'quelle'        => array( 'x' ),
					'e_mail'        => 'anna@',
					'einverstanden' => '1',
					'titel'         => 'x',
					'unknown'       => 'x',
				)
			)
		);
	}

	public function test_attributes_are_matched_to_field_names(): void {
		$this->assertSame(
			array(
				'kurs'   => 'B',
				'quelle' => 'flyer',
			),
			Prefill::from_attributes(
				array(
					'id'     => '12',
					'kurs'   => 'B',
					'quelle' => 'flyer',
					0        => 'stray',
				)
			)
		);
	}
}
